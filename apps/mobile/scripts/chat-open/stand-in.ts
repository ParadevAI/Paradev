/**
 * Stands in for a cloud box, for a dev API with or without cloud access. Its
 * times are NOT a measurement of a real box.
 *
 * - API proxy (RELAY_PORT): passes each request to the dev API. For a signed-in
 *   user it answers `cloudWorkspace.list` and `cloudWorkspace.access` itself,
 *   and only for the seeded stand-in workspaces. The API never gets a seeded id
 *   to wake, so nothing real is reached.
 * - Box (SANDBOX_GATE_DEV_PORT): the real chat runtime and router on a journal
 *   with the seeded chats, behind a scripted agent. Asleep, it answers 410 as
 *   the gate does.
 * - Control: POST /__stand-in {"awake":false}, with any of the faults in
 *   DEFAULTS, or "newEpoch":true to start the chats' journals again. Each POST sets the ones it leaves out back to their default.
 *
 *   bun scripts/chat-open/stand-in.ts
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { type DeltaChannel, parseCursor } from "@superset/chat/protocol";
import {
	type ChatRuntime,
	createChatRouter,
	createChatRuntime,
	createWsSink,
	FakeHarness,
	type HarnessRegistry,
	type ScriptedEvent,
} from "@superset/chat-runtime";
import { MIN_HOST_SERVICE_VERSION } from "@superset/shared/host-version";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { createBunChatDb, serve } from "./bun-runtime";
import { chatEvents } from "./content";
import {
	STAND_IN_CHATS,
	STAND_IN_ENVIRONMENT_ID,
	STAND_IN_HARNESS,
} from "./fixtures";
import { applyWorktreeEnv } from "./worktree-env";

applyWorktreeEnv();
const API = process.env.NEXT_PUBLIC_API_URL ?? "";
const PROXY_PORT = Number(process.env.RELAY_PORT);
const BOX_PORT = Number(process.env.SANDBOX_GATE_DEV_PORT);
const BOX_URL = process.env.SANDBOX_GATE_ORIGIN ?? "";
if (
	![API, BOX_URL].every((url) =>
		/^http:\/\/(localhost|127\.0\.0\.1):/.test(url),
	)
)
	throw new Error("The API and the gate origin must be local");
/** Production's p50 wake. */
const DEFAULT_WAKE_MS = 6_400;
const TICKET_MS = 60 * 60 * 1000;
const DATA_DIR = join(import.meta.dirname, "../../../../.tmp/chat-open/box");
mkdirSync(DATA_DIR, { recursive: true });

const now = Date.now();
const DEFAULTS = {
	wakeMs: DEFAULT_WAKE_MS,
	failWakes: 0,
	/** Holds each address read (`access` with no wake). */
	addressMs: 0,
	/** Refuses this many address reads. */
	failAddresses: 0,
	/** Holds each request that asks for the gate origin. */
	gateMs: 0,
};
let settings = { ...DEFAULTS };
let awakeSince: number | null = null;
let waking: Promise<boolean> | null = null;

/** The scripted agent refuses a prompt when it has no turn left for it, and reads its turns at each prompt. */
const SCRIPTED_TURNS = 20;

function reply(): ScriptedEvent[] {
	const turn = { id: randomUUID(), startedAtMs: Date.now() };
	return [
		{ kind: "turn", turn: { ...turn, status: "running" } },
		{
			kind: "item",
			turnId: turn.id,
			item: {
				id: randomUUID(),
				kind: "agent_message",
				startedAtMs: turn.startedAtMs,
				completedAtMs: turn.startedAtMs,
				text: "The stand-in got the prompt.",
			},
		},
		{
			kind: "turn",
			turn: { ...turn, status: "completed", completedAtMs: Date.now() },
		},
		{ kind: "session", session: { status: "idle" } },
	];
}

const harnesses: HarnessRegistry = new Map([
	[
		STAND_IN_HARNESS,
		(options) =>
			new FakeHarness({
				start: [
					{
						kind: "session",
						session: {
							status: "idle",
							harness: STAND_IN_HARNESS,
							...(options.resume?.harnessSessionId
								? { harnessSessionId: options.resume.harnessSessionId }
								: {}),
						},
					},
				],
				get turns() {
					return Array.from({ length: SCRIPTED_TURNS }, reply);
				},
			}),
	],
]);

/** A new epoch makes every cursor a client kept invalid, so its stream resets. */
function startRuntime(newEpoch: boolean): ChatRuntime {
	const started = createChatRuntime({
		dataDir: DATA_DIR,
		openDatabase: createBunChatDb,
		harnesses,
	});
	for (const chat of STAND_IN_CHATS) {
		const events = chatEvents(chat.size);
		started.journal.importSession({
			session: {
				sessionId: chat.sessionId,
				scopeId: chat.workspaceId,
				harness: STAND_IN_HARNESS,
				harnessSessionId: chat.harnessSessionId,
				title: chat.name,
				lastSeq: events.length + 1,
			},
			events,
			replace: newEpoch,
		});
	}
	return started;
}

let runtime = startRuntime(true);
let router = createChatRouter(runtime, { resolveCwd: () => DATA_DIR });

async function sleepBox(newEpoch: boolean) {
	awakeSince = null;
	await runtime.dispose();
	runtime = startRuntime(newEpoch);
	router = createChatRouter(runtime, { resolveCwd: () => DATA_DIR });
}

/** A box awake since before the open: its agents run. */
function wakeWithAgents() {
	awakeSince = Date.now() - 60_000;
	for (const chat of STAND_IN_CHATS)
		runtime.commands.continueSession({
			sessionId: chat.sessionId,
			cwd: DATA_DIR,
			harnessSessionId: chat.harnessSessionId,
		});
}

function wake(): Promise<boolean> {
	if (awakeSince !== null) return Promise.resolve(true);
	waking ??= sleep(settings.wakeMs).then(() => {
		waking = null;
		if (settings.failWakes > 0) {
			settings.failWakes -= 1;
			return false;
		}
		awakeSince = Date.now();
		return true;
	});
	return waking;
}

const signedOut = (entry: unknown): boolean =>
	JSON.stringify(entry ?? null).includes('"code":"UNAUTHORIZED"');
const isStandInChat = (id: unknown): boolean =>
	STAND_IN_CHATS.some((chat) => chat.workspaceId === id);
const result = (value: unknown) => ({
	result: { data: superjson.serialize(value) },
});
const refusal = (reason: string) => ({
	error: superjson.serialize({
		message: `Stand-in: ${reason}`,
		code: -32603,
		data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 500 },
	}),
});

async function userIdOf(headers: Headers): Promise<string | null> {
	const response = await fetch(`${API}/api/auth/get-session`, { headers });
	const session = (await response.json().catch(() => null)) as {
		user?: { id: string };
	} | null;
	return session?.user?.id ?? null;
}

function listed(organizationId: string, createdByUserId: string | null) {
	return STAND_IN_CHATS.map((chat, index) => ({
		id: chat.workspaceId,
		organizationId,
		name: chat.name,
		branch: chat.name,
		baseBranch: "main",
		provider: "vercel",
		providerSandboxId: `stand-in-${chat.workspaceId}`,
		sandboxUrl: null,
		status: awakeSince === null ? "asleep" : "awake",
		visibility: "just_me",
		environmentId: STAND_IN_ENVIRONMENT_ID,
		hostVersion: null,
		bootAgentCredentialDigest: null,
		agentStatus: null,
		agentStatusAt: null,
		prompt: null,
		description: null,
		projectId: null,
		deletedAt: null,
		usageStopAt: null,
		sandboxExpiresAt: null,
		sandboxSessionId: null,
		machineSize: null,
		createdByUserId,
		failureReason: null,
		failedAt: null,
		workspaceDrive: null,
		version: 1,
		createdAt: new Date(now - index * 1000),
		updatedAt: new Date(now),
		createdBy: null,
		presence: [],
		tags: [],
	}));
}

async function standInFor(procedure: string, input: unknown, headers: Headers) {
	const fields = (input ?? {}) as {
		id?: string;
		wake?: boolean;
		organizationId?: string;
		archived?: boolean;
	};
	if (procedure === "cloudWorkspace.list" && fields.organizationId)
		return result(
			fields.archived
				? []
				: listed(fields.organizationId, await userIdOf(headers)),
		);
	if (procedure === "cloudWorkspace.access" && isStandInChat(fields.id)) {
		if (fields.wake) {
			if (!(await wake())) return refusal("the wake failed");
		} else {
			await sleep(settings.addressMs);
			if (settings.failAddresses > 0) {
				settings.failAddresses -= 1;
				return refusal("the address failed");
			}
		}
		return result({
			url: BOX_URL,
			token: "stand-in",
			expiresAt: new Date(Date.now() + TICKET_MS),
			running: awakeSince !== null,
			agentsToRestart: [],
			agentCredentialsChanged: false,
			desktop: { url: BOX_URL, token: "stand-in" },
		});
	}
	return null;
}

function inputsOf(url: URL, body: string): unknown[] {
	const raw = body || url.searchParams.get("input") || "null";
	const parsed = JSON.parse(raw);
	const entries = url.searchParams.has("batch")
		? Object.values(parsed ?? {})
		: [parsed];
	return entries.map((entry) => (entry as { json?: unknown } | null)?.json);
}

/** The body with an unknown id in place of each seeded one that `access` would wake. */
function withoutSeededAccess(body: string, procedures: string[]): string {
	if (!body || !procedures.includes("cloudWorkspace.access")) return body;
	const parsed = JSON.parse(body);
	const entries = procedures.length > 1 || parsed["0"] ? parsed : { 0: parsed };
	for (const [index, procedure] of procedures.entries()) {
		const fields = entries[index]?.json;
		if (procedure === "cloudWorkspace.access" && isStandInChat(fields?.id))
			fields.id = randomUUID();
	}
	return JSON.stringify(parsed);
}

serve({
	hostname: "127.0.0.1",
	port: PROXY_PORT,
	idleTimeout: 255,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/__stand-in" && request.method === "POST") {
			const {
				awake,
				newEpoch = false,
				...faults
			} = (await request.json()) as {
				awake?: boolean;
				newEpoch?: boolean;
			} & Partial<typeof DEFAULTS>;
			settings = { ...DEFAULTS, ...faults };
			await sleepBox(newEpoch);
			if (awake) wakeWithAgents();
			return Response.json({ awake: awakeSince !== null, ...settings });
		}
		if (!url.pathname.startsWith("/api/"))
			return new Response(null, { status: 503 });
		const body = await request.text();
		const procedures =
			url.pathname.match(/^\/api\/trpc\/(.+)$/)?.[1]?.split(",") ?? [];
		const headers = new Headers(request.headers);
		headers.delete("host");
		headers.delete("content-length");
		headers.set("accept-encoding", "identity");
		const response = await fetch(new URL(`${url.pathname}${url.search}`, API), {
			method: request.method,
			headers,
			body: withoutSeededAccess(body, procedures) || undefined,
			redirect: "manual",
		});
		if (procedures.includes("cloudWorkspace.gateOrigin"))
			await sleep(settings.gateMs);
		if (
			!procedures.includes("cloudWorkspace.list") &&
			!procedures.includes("cloudWorkspace.access")
		)
			return response;
		const answer = await response.json();
		const entries: unknown[] = Array.isArray(answer) ? answer : [answer];
		const inputs = inputsOf(url, body);
		const answered = await Promise.all(
			entries.map(async (entry, index) =>
				signedOut(entry)
					? entry
					: ((await standInFor(
							procedures[index] ?? "",
							inputs[index],
							headers,
						)) ?? entry),
			),
		);
		const replaced = answered.some((entry, index) => entry !== entries[index]);
		const failed = answered.some((entry) => "error" in (entry as object));
		return Response.json(Array.isArray(answer) ? answered : answered[0], {
			status: !replaced
				? response.status
				: failed
					? answered.length > 1
						? 207
						: 500
					: 200,
		});
	},
});

function hostAnswer(procedure: string): unknown {
	switch (procedure) {
		case "host.info":
			return {
				hostId: "stand-in",
				hostName: "stand-in",
				version: MIN_HOST_SERVICE_VERSION,
				installSource: null,
				organization: null,
				platform: "linux",
				arch: "x64",
				uptime: (Date.now() - (awakeSince ?? Date.now())) / 1000,
			};
		case "workspace.list":
			return STAND_IN_CHATS.map((chat) => ({
				id: chat.workspaceId,
				name: chat.name,
				branch: chat.name,
				projectId: null,
				worktreePath: DATA_DIR,
				type: "worktree",
				createdAt: now,
			}));
		case "terminal.list":
			return { sessions: [] };
		case "terminalAgents.list":
			return [];
		default:
			return undefined;
	}
}

type StreamData = { url: string; close: (() => void) | null };

serve<StreamData>({
	hostname: "127.0.0.1",
	port: BOX_PORT,
	idleTimeout: 255,
	async fetch(request, server) {
		if (awakeSince === null) return new Response(null, { status: 410 });
		const url = new URL(request.url);
		if (/^\/chat-v3\/sessions\/[^/]+\/stream$/.test(url.pathname))
			return server.upgrade(request, {
				data: { url: request.url, close: null },
			})
				? undefined
				: new Response(null, { status: 400 });
		if (url.pathname.startsWith("/chat-v3/trpc"))
			return fetchRequestHandler({
				endpoint: "/chat-v3/trpc",
				req: request,
				router,
			});
		const answer = hostAnswer(url.pathname.replace(/^\/trpc\//, ""));
		if (answer !== undefined) return Response.json(result(answer));
		return Response.json(
			{
				error: superjson.serialize({
					message: "Stand-in: not served",
					code: -32004,
					data: { code: "NOT_FOUND", httpStatus: 404 },
				}),
			},
			{ status: 404 },
		);
	},
	websocket: {
		open(socket) {
			const url = new URL(socket.data.url);
			const sessionId = decodeURIComponent(url.pathname.split("/")[3] ?? "");
			const since = url.searchParams.get("since");
			const subscription = runtime.subscribe(
				sessionId,
				{
					since: since === null ? undefined : parseCursor(since),
					deltas: (url.searchParams.get("deltas") ?? "")
						.split(",")
						.filter(Boolean) as DeltaChannel[],
					nestedSubagents: url.searchParams.get("nestedSubagents") === "1",
				},
				createWsSink({
					send: (data) => void socket.send(data),
					close: () => socket.close(),
					onclose: null,
				}),
			);
			socket.data.close = () => subscription.unsubscribe();
		},
		message() {},
		close: (socket) => socket.data.close?.(),
	},
});
console.log(`stand-in: API proxy on ${PROXY_PORT}, box on ${BOX_PORT}, asleep`);
