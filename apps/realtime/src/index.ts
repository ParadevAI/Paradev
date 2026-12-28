import * as Sentry from "@sentry/cloudflare";
import { parseBoxPressure } from "@superset/shared/box-pressure";
import {
	parseChannelRealtimeEvent,
	USER_EVENTS_PATH,
	USERS_PUBLISH_PATH,
} from "@superset/shared/channels";
import {
	CHATS_PUBLISH_PATH,
	CHATS_REALTIME_PATH,
	chatsTicketFromProtocols,
	isChatsChannel,
	verifyChatsRealtimeTicket,
} from "@superset/shared/chats-realtime";
import type { MoveBookRequest } from "@superset/shared/move-book";
import {
	MAX_PAGE_STORAGE_KEY_LENGTH,
	MAX_PAGE_STORAGE_VALUE_BYTES,
	PAGE_STORAGE_TICKET_SECONDS,
	type PageStorageReadback,
	type PageStorageWriteRequest,
	parsePageStorageScope,
} from "@superset/shared/page-storage";
import { readable, writableFor } from "@superset/shared/page-storage-access";
import type { PageStorageHubRequest } from "@superset/shared/page-storage-hub";
import {
	isRealtimeNudgeKind,
	isRealtimeUpdate,
} from "@superset/shared/realtime";
import {
	signPageConnectTicket,
	verifyAgentSessionTicket,
	verifyPageConnectTicket,
} from "@superset/shared/usercontent";
import { verifyJWT, workerAccessAllowed } from "@superset/shared/verify-jwt";
import { parseVersionedWorkspaceAccess } from "@superset/shared/workspace-access";
import type { Context } from "hono";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { getServerByName } from "partyserver";
import type {
	AppendInput,
	MessageInput,
} from "./agent-session/AgentSessionLog";
import { AgentSessionHub } from "./agent-session-hub";
import { ChatsChannel } from "./chats-channel";
import { MoveHub } from "./move-hub";
import { ORG_USER_HEADER, OrgHub } from "./org-hub";
import { CLAIMS_HEADER, PageHub } from "./page-hub";
import type { RealtimeEnv } from "./types";
import { UserHub } from "./user-hub";
import { encodeClaimsHeader } from "./utils/claimsHeader";
import { readBodyWithin } from "./utils/readBodyWithin";
import { type SessionAccess, ticketAllows } from "./utils/sessionTicketScope";
import { WORKSPACE_CLAIMS_HEADER, WorkspaceHub } from "./workspace-hub";

type AppContext = { Bindings: RealtimeEnv };

const app = new Hono<AppContext>();

const MAX_STORAGE_WRITE_BODY_BYTES = MAX_PAGE_STORAGE_VALUE_BYTES + 4 * 1024;

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

app.use("*", cors());

app.get("/health", (c) => c.json({ ok: true }));

function extractToken(c: Context<AppContext>): string | null {
	const header = c.req.header("Authorization");
	if (header?.startsWith("Bearer ")) return header.slice(7);
	return c.req.query("token") ?? null;
}

// A failed auth on a WebSocket upgrade completes the handshake and closes
// with a reason, the only way a browser client can see why.
function acceptAndClose(code: number, reason: string): Response {
	const pair = new WebSocketPair();
	pair[1].accept();
	pair[1].close(code, reason);
	return new Response(null, { status: 101, webSocket: pair[0] });
}

// ── Subscribe: one socket per window, per organization ─────────────

app.get("/v2/org/:organizationId/nudges", async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "WebSocket upgrade required" }, 426);
	}
	const organizationId = c.req.param("organizationId");
	const token = extractToken(c);
	if (!token) return acceptAndClose(4401, "Unauthorized");
	const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
	if (!auth) return acceptAndClose(4401, "Unauthorized");
	// Nudges carry no data and presence is org-wide, so membership is the whole check.
	if (!auth.organizationIds.includes(organizationId)) {
		return acceptAndClose(4403, "Not a member of this organization");
	}
	const stub = await getServerByName(c.env.OrgHub, organizationId);
	return stub.fetch("https://realtime/subscribe", {
		headers: { Upgrade: "websocket", [ORG_USER_HEADER]: auth.sub },
	});
});

app.post("/v2/page/:pageId/storage/admin", async (c) => {
	const token = extractToken(c);
	if (!token || token !== c.env.NUDGE_SECRET) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const request = (await c.req
		.json()
		.catch(() => null)) as PageStorageHubRequest | null;
	if (!request || typeof request.op !== "string") {
		return c.json({ error: "op required" }, 400);
	}
	const stub = await getServerByName(c.env.PageHub, c.req.param("pageId"));
	return c.json(await stub.apply(request));
});

app.post("/v2/org/:organizationId/moves", async (c) => {
	const token = extractToken(c);
	if (!token || token !== c.env.NUDGE_SECRET) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const request = (await c.req
		.json()
		.catch(() => null)) as MoveBookRequest | null;
	if (!request || typeof request.op !== "string") {
		return c.json({ error: "op required" }, 400);
	}
	const stub = await getServerByName(
		c.env.MoveHub,
		c.req.param("organizationId"),
	);
	return c.json(await stub.apply(request));
});

app.post("/v2/page/:pageId/storage/manifest-changed", async (c) => {
	const token = extractToken(c);
	if (!token || token !== c.env.NUDGE_SECRET) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const stub = await getServerByName(c.env.PageHub, c.req.param("pageId"));
	await stub.manifestChanged();
	return c.json({ ok: true });
});

app.post("/v2/page/:pageId/storage/ticket", async (c) => {
	const pageId = c.req.param("pageId");
	const token = extractToken(c);
	if (!token) return c.json({ error: "Unauthorized" }, 401);
	const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
	if (!auth?.sub) return c.json({ error: "Unauthorized" }, 401);

	const stub = await getServerByName(c.env.PageHub, pageId);
	const manifest = await stub.readManifest();
	if (!manifest) return c.json({ error: "Not found" }, 404);

	const viewer = { userId: auth.sub, organizationIds: auth.organizationIds };
	if (!readable(manifest, viewer)) {
		return c.json({ error: "Forbidden" }, 403);
	}

	const nonce = crypto.randomUUID();
	const ticket = await signPageConnectTicket(c.env.NUDGE_SECRET, {
		pageId,
		userId: auth.sub,
		name: auth.name ?? "Someone",
		image: auth.image ?? null,
		organizationIds: auth.organizationIds,
		author: manifest.createdByUserId === auth.sub,
		writable: writableFor(manifest, viewer),
		nonce,
		exp: Math.floor(Date.now() / 1000) + PAGE_STORAGE_TICKET_SECONDS,
	});

	return c.json({ ticket });
});

app.get("/v2/page/:pageId/storage/records", async (c) => {
	const pageId = c.req.param("pageId");
	const token = extractToken(c);
	if (!token) return c.json({ error: "Unauthorized" }, 401);
	const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
	if (!auth?.sub) return c.json({ error: "Unauthorized" }, 401);

	const key = c.req.query("key");
	if (
		key !== undefined &&
		(key.length === 0 || key.length > MAX_PAGE_STORAGE_KEY_LENGTH)
	) {
		return c.json(
			{
				error: `A storage key is 1 to ${MAX_PAGE_STORAGE_KEY_LENGTH} characters`,
			},
			400,
		);
	}
	const scope = parsePageStorageScope(c.req.query("scope"));
	if (!scope) {
		return c.json({ error: "A storage scope is slot, private or shared" }, 400);
	}

	const stub = await getServerByName(c.env.PageHub, pageId);
	const manifest = await stub.readManifest();
	if (!manifest) return c.json({ error: "Not found" }, 404);

	const viewer = { userId: auth.sub, organizationIds: auth.organizationIds };
	if (!readable(manifest, viewer)) {
		return c.json({ error: "You cannot read this page's storage" }, 403);
	}

	const body: PageStorageReadback =
		key === undefined
			? { pageId, keys: await stub.storageKeys(auth.sub) }
			: {
					pageId,
					key,
					scope,
					records: await stub.storageRecords(key, scope, auth.sub),
				};
	return c.json(body);
});

app.post("/v2/page/:pageId/storage/records", async (c) => {
	const pageId = c.req.param("pageId");
	const token = extractToken(c);
	if (!token) return c.json({ error: "Unauthorized" }, 401);
	const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
	if (!auth?.sub) return c.json({ error: "Unauthorized" }, 401);

	const tooLarge = () =>
		c.json(
			{
				error: `A stored value is at most ${MAX_PAGE_STORAGE_VALUE_BYTES} bytes`,
				code: "quota_exceeded",
			},
			413,
		);
	if (
		Number(c.req.header("content-length") ?? 0) > MAX_STORAGE_WRITE_BODY_BYTES
	) {
		return tooLarge();
	}
	const text = await readBodyWithin(
		c.req.raw.body,
		MAX_STORAGE_WRITE_BODY_BYTES,
	).catch(() => "");
	if (text === null) return tooLarge();

	const request = parseJson(text) as PageStorageWriteRequest | null;
	if (
		!request ||
		(request.op !== "set" && request.op !== "remove") ||
		typeof request.key !== "string" ||
		request.key.length === 0 ||
		request.key.length > MAX_PAGE_STORAGE_KEY_LENGTH
	) {
		return c.json(
			{
				error: `A write needs op set or remove and a key of 1 to ${MAX_PAGE_STORAGE_KEY_LENGTH} characters`,
			},
			400,
		);
	}

	const stub = await getServerByName(c.env.PageHub, pageId);
	const manifest = await stub.readManifest();
	if (!manifest) return c.json({ error: "Not found" }, 404);

	const viewer = { userId: auth.sub, organizationIds: auth.organizationIds };
	if (!writableFor(manifest, viewer)) {
		return c.json({ error: "You cannot write this page's storage" }, 403);
	}

	const result = await stub.storageWrite(
		{
			userId: auth.sub,
			name: auth.name ?? null,
			image: auth.image ?? null,
		},
		request,
	);
	if (result.ok) return c.json({ ok: true });
	return c.json(
		{ error: result.message, code: result.code },
		result.code === "quota_exceeded"
			? 413
			: result.code === "rate_limited"
				? 429
				: 400,
	);
});

app.get("/v2/page/:pageId/storage/socket", async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "WebSocket upgrade required" }, 426);
	}
	const pageId = c.req.param("pageId");
	const ticket = c.req.query("ticket");
	if (!ticket) return acceptAndClose(4401, "Unauthorized");
	const claims = await verifyPageConnectTicket(c.env.NUDGE_SECRET, ticket);
	if (
		!claims ||
		claims.pageId !== pageId ||
		!claims.userId ||
		!(await workerAccessAllowed(c.env.NEXT_PUBLIC_API_URL, "Realtime", ticket))
	) {
		return acceptAndClose(4401, "Unauthorized");
	}

	const stub = await getServerByName(c.env.PageHub, pageId);
	const headers = new Headers({ Upgrade: "websocket" });
	headers.set(
		CLAIMS_HEADER,
		encodeClaimsHeader({
			userId: claims.userId,
			name: claims.name,
			image: claims.image,
			organizationIds: claims.organizationIds,
			nonce: claims.nonce,
		}),
	);
	const origin = c.req.header("origin");
	if (origin) headers.set("origin", origin);
	return stub.fetch("https://realtime/subscribe", { headers });
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

app.get("/v2/page/:pageId/presence", async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "WebSocket upgrade required" }, 426);
	}
	const pageId = c.req.param("pageId");
	if (!UUID.test(pageId)) return acceptAndClose(4403, "Not found");

	let claims: {
		userId: string;
		name: string;
		image: string | null;
		organizationIds: string[];
		guest: boolean;
	};
	const token = extractToken(c);
	const guestId = c.req.query("guest");
	if (token) {
		const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
		if (!auth) return acceptAndClose(4401, "Unauthorized");
		claims = {
			userId: auth.sub,
			name: auth.name ?? "Someone",
			image: auth.image ?? null,
			organizationIds: auth.organizationIds,
			guest: false,
		};
	} else if (guestId && UUID.test(guestId)) {
		const ip = c.req.header("cf-connecting-ip") ?? "unknown";
		const [byIp, byPage] = await Promise.all([
			c.env.GUEST_PRESENCE_BY_IP.limit({ key: ip }),
			c.env.GUEST_PRESENCE_BY_PAGE.limit({ key: pageId }),
		]);
		if (!byIp.success || !byPage.success) {
			return acceptAndClose(4429, "Too many requests");
		}
		claims = {
			userId: `guest:${guestId}`,
			name: "",
			image: null,
			organizationIds: [],
			guest: true,
		};
	} else {
		return acceptAndClose(4401, "Unauthorized");
	}

	const stub = await getServerByName(c.env.PageHub, pageId);
	const headers = new Headers({ Upgrade: "websocket" });
	headers.set(CLAIMS_HEADER, encodeClaimsHeader({ ...claims, presence: true }));
	return stub.fetch("https://realtime/presence", { headers });
});

app.get("/organization/:organizationId/workspace/:workspaceId", async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "WebSocket upgrade required" }, 426);
	}
	const organizationId = c.req.param("organizationId");
	const workspaceId = c.req.param("workspaceId");
	if (!UUID.test(workspaceId)) return acceptAndClose(4403, "Not found");
	const token = extractToken(c);
	if (!token) return acceptAndClose(4401, "Unauthorized");
	const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
	if (!auth) return acceptAndClose(4401, "Unauthorized");
	if (!auth.organizationIds.includes(organizationId)) {
		return acceptAndClose(4403, "Not a member of this organization");
	}
	const { success } = await c.env.WORKSPACE_PRESENCE_BY_USER.limit({
		key: auth.sub,
	});
	if (!success) return acceptAndClose(4429, "Too many requests");
	const stub = await getServerByName(
		c.env.WorkspaceHub,
		`${organizationId}:${workspaceId}`,
	);
	const headers = new Headers({ Upgrade: "websocket" });
	headers.set(
		WORKSPACE_CLAIMS_HEADER,
		encodeClaimsHeader({
			userId: auth.sub,
			name: auth.name ?? "Someone",
			image: auth.image ?? null,
			organizationIds: auth.organizationIds,
			teamIds: auth.teamIds,
			observer: c.req.query("observe") === "1",
		}),
	);
	return stub.fetch("https://realtime/presence", { headers });
});

app.get(
	"/organization/:organizationId/workspace/:workspaceId/forwards",
	async (c) => {
		const organizationId = c.req.param("organizationId");
		const workspaceId = c.req.param("workspaceId");
		if (!UUID.test(workspaceId)) return c.json({ error: "Not found" }, 404);
		const token = extractToken(c);
		const stubName = `${organizationId}:${workspaceId}`;

		if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
			if (!token || !secretMatches(token, c.env.NUDGE_SECRET)) {
				return c.json({ error: "Unauthorized" }, 401);
			}
			const stub = await getServerByName(c.env.WorkspaceHub, stubName);
			return c.json({ forwards: await stub.listForwards() });
		}

		if (!token) return acceptAndClose(4401, "Unauthorized");
		const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
		if (!auth) return acceptAndClose(4401, "Unauthorized");
		if (!auth.organizationIds.includes(organizationId)) {
			return acceptAndClose(4403, "Not a member of this organization");
		}
		const { success } = await c.env.WORKSPACE_PRESENCE_BY_USER.limit({
			key: auth.sub,
		});
		if (!success) return acceptAndClose(4429, "Too many requests");
		const stub = await getServerByName(c.env.WorkspaceHub, stubName);
		const headers = new Headers({ Upgrade: "websocket" });
		headers.set(
			WORKSPACE_CLAIMS_HEADER,
			encodeClaimsHeader({
				userId: auth.sub,
				name: auth.name ?? "Someone",
				image: auth.image ?? null,
				organizationIds: auth.organizationIds,
				teamIds: auth.teamIds,
				forwarder: true,
			}),
		);
		return stub.fetch("https://realtime/forwards", { headers });
	},
);

app.post(
	"/organization/:organizationId/workspace/:workspaceId/access",
	async (c) => {
		const token = extractToken(c);
		if (!token || token !== c.env.NUDGE_SECRET) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const versioned = parseVersionedWorkspaceAccess(
			await c.req.json().catch(() => null),
		);
		if (!versioned) return c.json({ error: "access required" }, 400);
		const organizationId = c.req.param("organizationId");
		const stub = await getServerByName(
			c.env.WorkspaceHub,
			`${organizationId}:${c.req.param("workspaceId")}`,
		);
		await stub.accessChanged(versioned);
		return c.json({ ok: true });
	},
);

// ── A user's own events (channels) ───────────────────────────────────

app.get(USER_EVENTS_PATH, async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "WebSocket upgrade required" }, 426);
	}
	const token = extractToken(c);
	if (!token) return acceptAndClose(4401, "Unauthorized");
	const auth = await verifyJWT(token, c.env.NEXT_PUBLIC_API_URL);
	if (!auth?.sub) return acceptAndClose(4401, "Unauthorized");
	const stub = await getServerByName(c.env.UserHub, auth.sub);
	return stub.fetch("https://realtime/subscribe", {
		headers: { Upgrade: "websocket" },
	});
});

const MAX_PUBLISH_RECIPIENTS = 500;

function secretMatches(token: string, secret: string): boolean {
	const encoder = new TextEncoder();
	const given = encoder.encode(token);
	const expected = encoder.encode(secret);
	return (
		given.byteLength === expected.byteLength &&
		crypto.subtle.timingSafeEqual(given, expected)
	);
}

app.post(USERS_PUBLISH_PATH, async (c) => {
	const token = extractToken(c);
	if (!token || !secretMatches(token, c.env.NUDGE_SECRET)) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const body = (await c.req.json().catch(() => null)) as {
		userIds?: unknown;
		event?: unknown;
	} | null;
	const userIds = body?.userIds;
	if (
		!Array.isArray(userIds) ||
		userIds.length > MAX_PUBLISH_RECIPIENTS ||
		!userIds.every((id) => typeof id === "string" && UUID.test(id))
	) {
		return c.json({ error: "userIds required" }, 400);
	}
	const event = parseChannelRealtimeEvent(body?.event);
	if (!event) return c.json({ error: "unknown event" }, 400);
	const results = await Promise.allSettled(
		userIds.map(async (userId) => {
			const stub = await getServerByName(c.env.UserHub, userId);
			await stub.publish(event);
		}),
	);
	const failed = results.filter((result) => result.status === "rejected");
	if (failed.length > 0) {
		console.warn(
			`[user-events] ${event.type} failed for ${failed.length} of ${userIds.length}`,
		);
	}
	return c.json({ ok: true });
});

// ── Chats: one channel per group and per user, resumed by seq ────────

function chatsChannelStub(env: RealtimeEnv, channel: string) {
	return env.ChatsChannel.get(env.ChatsChannel.idFromName(channel));
}

app.get(`${CHATS_REALTIME_PATH}/:channel`, async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "WebSocket upgrade required" }, 426);
	}
	const channel = c.req.param("channel");
	const ticket = chatsTicketFromProtocols(
		c.req.header("Sec-WebSocket-Protocol") ?? null,
	);
	const grant = ticket
		? await verifyChatsRealtimeTicket(c.env.NUDGE_SECRET, ticket)
		: null;
	if (
		!grant ||
		!ticket ||
		!(await workerAccessAllowed(c.env.NEXT_PUBLIC_API_URL, "Realtime", ticket))
	)
		return c.json({ error: "Unauthorized" }, 401);
	if (!grant.channels.includes(channel)) {
		return c.json({ error: "Forbidden" }, 403);
	}
	const since = c.req.query("since");
	const forward = new URL("https://channel/connect");
	forward.searchParams.set("channel", channel);
	forward.searchParams.set("exp", String(grant.exp));
	if (since && /^\d+$/.test(since)) forward.searchParams.set("since", since);
	return chatsChannelStub(c.env, channel).fetch(
		new Request(forward.toString(), c.req.raw),
	);
});

app.post(CHATS_PUBLISH_PATH, async (c) => {
	const token = extractToken(c);
	if (!token || !secretMatches(token, c.env.NUDGE_SECRET)) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const body = (await c.req.json().catch(() => null)) as {
		channel?: unknown;
		data?: unknown;
		ephemeral?: unknown;
	} | null;
	if (
		!body ||
		typeof body.channel !== "string" ||
		!isChatsChannel(body.channel) ||
		body.data === undefined
	) {
		return c.json({ error: "expected { channel, data }" }, 400);
	}
	const seq = await chatsChannelStub(c.env, body.channel).publish(
		body.channel,
		JSON.stringify(body.data),
		body.ephemeral === true,
	);
	return c.json({ seq });
});

// ── Emit: the API, after a write ────────────────────────────────────

app.post("/v2/box-pressure", async (c) => {
	const token = extractToken(c);
	if (!token || !secretMatches(token, c.env.NUDGE_SECRET)) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const body = (await c.req.json().catch(() => null)) as {
		organizationId?: unknown;
		workspaceId?: unknown;
		pressure?: unknown;
	} | null;
	const organizationId = body?.organizationId;
	const workspaceId = body?.workspaceId;
	if (
		typeof organizationId !== "string" ||
		organizationId.length === 0 ||
		typeof workspaceId !== "string" ||
		!UUID.test(workspaceId)
	) {
		return c.json({ error: "organizationId and workspaceId required" }, 400);
	}
	const pressure =
		body?.pressure === null ? null : parseBoxPressure(body?.pressure);
	if (body?.pressure !== null && !pressure) {
		return c.json({ error: "invalid pressure" }, 400);
	}
	const stub = await getServerByName(c.env.OrgHub, organizationId);
	await stub.reportBoxPressure(workspaceId, pressure);
	return c.json({ ok: true });
});

app.post("/v2/nudge", async (c) => {
	const token = extractToken(c);
	if (!token || token !== c.env.NUDGE_SECRET) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const body = (await c.req.json().catch(() => null)) as {
		organizationId?: unknown;
		kind?: unknown;
		update?: unknown;
	} | null;
	const organizationId = body?.organizationId;
	if (typeof organizationId !== "string" || organizationId.length === 0) {
		return c.json({ error: "organizationId required" }, 400);
	}
	if (!isRealtimeNudgeKind(body?.kind)) {
		return c.json({ error: "unknown kind" }, 400);
	}
	if (body?.update !== undefined && !isRealtimeUpdate(body.update)) {
		return c.json({ error: "invalid update" }, 400);
	}
	const stub = await getServerByName(c.env.OrgHub, organizationId);
	await stub.nudge(body.kind, body?.update);
	return c.json({ ok: true });
});

// Exceptions only, as on the relay: console capture at this volume is a
// memory leak, and a peer going away is not an error.
// ── Agent sessions: one object per session, written by the agent worker ──

/** One write has all the tool results between two model answers, images too, each one twice: for the model and for readers. */
const MAX_AGENT_APPEND_BYTES = 16 * 1024 * 1024;

async function agentSessionTicket(
	c: Context<AppContext>,
	token: string | null,
	access: SessionAccess,
) {
	if (!token) return null;
	const claims = await verifyAgentSessionTicket(
		c.env.AGENT_SESSION_SECRET,
		token,
	);
	if (!claims || claims.sessionId !== c.req.param("sessionId")) return null;
	if (!ticketAllows(claims.scope, access)) return null;
	if (
		claims.userId &&
		!(await workerAccessAllowed(c.env.NEXT_PUBLIC_API_URL, "Realtime", token))
	)
		return null;
	return claims;
}

app.get("/v2/agent-runtime/sessions/:sessionId/stream", async (c) => {
	if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
		return c.json({ error: "WebSocket upgrade required" }, 426);
	}
	const claims = await agentSessionTicket(
		c,
		c.req.query("ticket") ?? extractToken(c),
		"events",
	);
	if (!claims) return acceptAndClose(4401, "Unauthorized");
	const target = new URL("https://realtime/subscribe");
	for (const key of ["since", "deltas"]) {
		const value = c.req.query(key);
		if (value) target.searchParams.set(key, value);
	}
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	return stub.fetch(target.toString(), { headers: { Upgrade: "websocket" } });
});

app.get("/v2/agent-runtime/sessions/:sessionId/events", async (c) => {
	const claims = await agentSessionTicket(c, extractToken(c), "events");
	if (!claims) return c.json({ error: "Unauthorized" }, 401);
	const limit = Math.min(
		Math.max(Number(c.req.query("limit") ?? 500) || 500, 1),
		1_000,
	);
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	const before = c.req.query("before");
	if (before !== undefined) {
		return c.json(await stub.eventsBefore(before || null, limit));
	}
	return c.json(await stub.eventsSince(c.req.query("since") ?? null, limit));
});

app.get("/v2/agent-runtime/sessions/:sessionId/head", async (c) => {
	const claims = await agentSessionTicket(c, extractToken(c), "head");
	if (!claims) return c.json({ error: "Unauthorized" }, 401);
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	return c.json(await stub.head());
});

app.get("/v2/agent-runtime/sessions/:sessionId/transcript", async (c) => {
	const claims = await agentSessionTicket(c, extractToken(c), "transcript");
	if (!claims) return c.json({ error: "Unauthorized" }, 401);
	const after = Math.max(Number(c.req.query("after") ?? 0) || 0, 0);
	const stepKey = c.req.query("stepKey");
	const turnId = c.req.query("turnId");
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	const entries = await stub.transcript(
		stepKey ? { stepKey } : { afterSeq: after, ...(turnId ? { turnId } : {}) },
	);
	if (entries === "deleted")
		return c.json({ error: "The session was deleted" }, 410);
	return c.json({ entries });
});

app.get("/v2/agent-runtime/sessions/:sessionId/inbox", async (c) => {
	const claims = await agentSessionTicket(c, extractToken(c), "inbox");
	if (!claims) return c.json({ error: "Unauthorized" }, 401);
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	const messages = await stub.inbox();
	if (messages === "deleted")
		return c.json({ error: "The session was deleted" }, 410);
	return c.json({ messages });
});

app.post("/v2/agent-runtime/sessions/:sessionId/append", async (c) => {
	const claims = await agentSessionTicket(c, extractToken(c), "append");
	if (!claims) return c.json({ error: "Unauthorized" }, 401);
	if (Number(c.req.header("content-length") ?? 0) > MAX_AGENT_APPEND_BYTES) {
		return c.json({ error: "Too large" }, 413);
	}
	const text = await readBodyWithin(
		c.req.raw.body,
		MAX_AGENT_APPEND_BYTES,
	).catch(() => "");
	if (text === null) return c.json({ error: "Too large" }, 413);
	const body = parseJson(text) as
		| (AppendInput & { kind?: undefined })
		| (MessageInput & { kind: "message" })
		| { kind: "read"; messageIds: unknown }
		| null;
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	if (body?.kind === "read") {
		const ids = body.messageIds;
		if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string"))
			return c.json({ error: "Invalid body" }, 400);
		await stub.markRead(ids);
		return c.json({ duplicate: false });
	}
	if (body?.kind === "message") {
		if (typeof body.messageId !== "string" || typeof body.text !== "string")
			return c.json({ error: "Invalid body" }, 400);
		const result = await stub.appendMessage({
			messageId: body.messageId,
			text: body.text,
		});
		if (result.deleted)
			return c.json({ error: "The session was deleted" }, 410);
		return c.json(result);
	}
	if (
		!body ||
		typeof body.stepKey !== "string" ||
		typeof body.turnId !== "string"
	) {
		return c.json({ error: "Invalid body" }, 400);
	}
	const result = await stub.append(body);
	if (result.deleted) return c.json({ error: "The session was deleted" }, 410);
	return c.json(result);
});

app.post("/v2/agent-runtime/sessions/:sessionId/archive", async (c) => {
	const claims = await agentSessionTicket(c, extractToken(c), "delete");
	if (!claims) return c.json({ error: "Unauthorized" }, 401);
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	await stub.archive();
	return c.body(null, 204);
});

app.delete("/v2/agent-runtime/sessions/:sessionId", async (c) => {
	const claims = await agentSessionTicket(c, extractToken(c), "delete");
	if (!claims) return c.json({ error: "Unauthorized" }, 401);
	const stub = await getServerByName(c.env.AgentSessionHub, claims.sessionId);
	await stub.deleteLog();
	return c.body(null, 204);
});

function isPeerGone(message: string): boolean {
	return (
		message === "Network connection lost." ||
		message.startsWith(
			"Connection closed: this Durable Object instance is no longer active",
		)
	);
}

const sentryOptions = (env: RealtimeEnv): Sentry.CloudflareOptions => ({
	dsn: env.SENTRY_DSN,
	sendDefaultPii: false,
	integrations: (defaults) =>
		defaults.filter((integration) => integration.name !== "Console"),
	beforeSend: (event) => {
		const message = event.exception?.values?.[0]?.value;
		return message && isPeerGone(message) ? null : event;
	},
});

const InstrumentedOrgHub = Sentry.instrumentDurableObjectWithSentry(
	sentryOptions,
	OrgHub,
);
const InstrumentedPageHub = Sentry.instrumentDurableObjectWithSentry(
	sentryOptions,
	PageHub,
);
const InstrumentedWorkspaceHub = Sentry.instrumentDurableObjectWithSentry(
	sentryOptions,
	WorkspaceHub,
);
const InstrumentedUserHub = Sentry.instrumentDurableObjectWithSentry(
	sentryOptions,
	UserHub,
);
const InstrumentedAgentSessionHub = Sentry.instrumentDurableObjectWithSentry(
	sentryOptions,
	AgentSessionHub,
);
const InstrumentedMoveHub = Sentry.instrumentDurableObjectWithSentry(
	sentryOptions,
	MoveHub,
);
const InstrumentedChatsChannel = Sentry.instrumentDurableObjectWithSentry(
	sentryOptions,
	ChatsChannel,
);
export {
	InstrumentedChatsChannel as ChatsChannel,
	InstrumentedOrgHub as OrgHub,
	InstrumentedPageHub as PageHub,
	InstrumentedWorkspaceHub as WorkspaceHub,
	InstrumentedUserHub as UserHub,
	InstrumentedAgentSessionHub as AgentSessionHub,
	InstrumentedMoveHub as MoveHub,
};

export default Sentry.withSentry(sentryOptions, {
	fetch: app.fetch,
} satisfies ExportedHandler<RealtimeEnv>);
