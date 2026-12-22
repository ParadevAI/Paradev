import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

stub(await import("../publish"), { publishChats: () => {} });

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsAgents,
	chatsHelpers,
	chatsMessages,
	chatsSessions,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { appCaller } = await import("./app-access");
const { handleBoxRequest } = await import("./box-api");
const { generateBoxKeys, signBoxCredential, signTurnToken } = await import(
	"./box-tokens"
);
const { inlineTurnRuns } = await import("./inline-runs");
const { setChatsTurnRuntime } = await import("./runtime");

type TurnDeps = import("./engine").TurnDeps;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const suffix = Date.now();
const keys = await generateBoxKeys();

const owner = createCallerFactory(createTRPCRouter({ chats: chatsRouter }))(
	createTRPCContext({
		session: {
			user: { id: OWNER, email: `${OWNER}@example.com` },
			session: { activeOrganizationId: ORG },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

let deps: TurnDeps;

interface Dev {
	devId: string;
	groupId: string;
	credential: string;
}

/** A Dev with a box whose proxy adds `credential`, and a turn of `runtime` running in its chat. */
async function devWithTurn(runtime: "box" | "function") {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: `Auth ${Math.random().toString(36).slice(2, 6)}`,
		color: "#F2B23E",
		description: "Checks credentials",
	});
	const boxId = `box_${crypto.randomUUID()}`;
	await db
		.update(chatsAgents)
		.set({ boxId, paradevAccess: true })
		.where(eq(chatsAgents.id, dev.id));
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.id,
			groupId: group.id,
			prompt: "check",
			userId: OWNER,
			runtime,
			status: "running",
			startedAt: new Date(),
		})
		.returning();
	if (!turn) throw new Error("the turn was not stored");
	const credential = await signBoxCredential(keys, {
		agentId: dev.id,
		boxId,
	});
	return {
		dev: { devId: dev.id, groupId: group.id, credential } satisfies Dev,
		turnId: turn.id,
	};
}

const tokenOf = async (dev: Dev, turnId: string, now?: number) =>
	(
		await signTurnToken(keys, {
			turnId,
			agentId: dev.devId,
			groupId: dev.groupId,
			now,
		})
	).token;

type Credentials = { box?: string; token?: string };

function headersFor(dev: Dev, credentials: Credentials) {
	return new Headers({
		"x-dev-chat": dev.groupId,
		"content-type": "application/json",
		...(credentials.box ? { "x-dev-box": credentials.box } : {}),
		...(credentials.token ? { "x-dev-turn": credentials.token } : {}),
	});
}

async function call(
	dev: Dev,
	credentials: Credentials,
	method: "GET" | "POST",
	path: string,
	body?: unknown,
) {
	const response = await handleBoxRequest(
		{
			keys,
			turns: deps,
			gatewayKey: "gateway-key",
			fetch: (async () =>
				Response.json({
					usage: { input_tokens: 1, output_tokens: 1 },
				})) as unknown as typeof fetch,
		},
		new Request(`http://api.test${path}`, {
			method,
			headers: headersFor(dev, credentials),
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		}),
		new URL(path, "http://api.test").pathname,
	);
	const said = (await response.json().catch(() => ({}))) as {
		code?: string;
		error?: { type?: string };
	};
	return { status: response.status, code: said.code ?? said.error?.type };
}

/** The chat, model and app routes, each as the status (and code) it answers. */
async function routes(dev: Dev, credentials: Credentials) {
	const app = await appCaller(keys, headersFor(dev, credentials)).then(
		() => ({ status: 200, code: undefined as string | undefined }),
		(error: { status: number; code: string }) => ({
			status: error.status,
			code: error.code,
		}),
	);
	return {
		read: await call(dev, credentials, "GET", "/cli/members"),
		post: await call(dev, credentials, "POST", "/cli/notify", {
			text: "is checking",
		}),
		model: await call(dev, credentials, "POST", "/model/v1/messages", {
			model: "m",
		}),
		app,
	};
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Auth Org", slug: `auth-org-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `auth-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(members).values({
		id: crypto.randomUUID(),
		organizationId: ORG,
		userId: OWNER,
		role: "member",
		createdAt: new Date(),
	});
});

beforeEach(() => {
	deps = {
		boxes: {
			wake: async (_agentId, { boxId }) => ({ id: boxId, url: "http://box" }),
			status: async () => null,
			stop: async () => {},
			destroy: async () => {},
			removeFiles: async () => {},
			readFiles: async (_agentId, paths) =>
				Object.fromEntries(paths.map((path) => [path, null])),
			commands: () => {
				throw new Error("a box turn runs no box commands");
			},
		},
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: inlineTurnRuns(() => deps),
		flags: { isFeatureEnabled: async () => false },
		boxKeys: async () => keys,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
	};
	setChatsTurnRuntime(deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER]));
});

const refusedAs = (code: string, status: number) => ({ status, code });

test("with only the box credential, a function turn's chat, model and app routes are refused", async () => {
	const { dev } = await devWithTurn("function");
	const refused = refusedAs("turn_token", 401);
	expect(await routes(dev, { box: dev.credential })).toEqual({
		read: refused,
		post: refused,
		model: { status: 401, code: "authentication_error" },
		app: refused,
	});
});

test("with the running turn's token, the same routes accept", async () => {
	const { dev, turnId } = await devWithTurn("function");
	const token = await tokenOf(dev, turnId);
	const accepted = await routes(dev, { token });
	expect(accepted.read.status).toBe(200);
	expect(accepted.post.status).toBe(204);
	expect(accepted.model.status).toBe(200);
	expect(accepted.app.status).toBe(200);
	expect((await routes(dev, { box: dev.credential, token })).post.status).toBe(
		204,
	);
});

test("chat search and opening a hit take the running turn's token and refuse the box credential alone", async () => {
	const { dev, turnId } = await devWithTurn("function");
	const [message] = await db
		.insert(chatsMessages)
		.values({
			groupId: dev.groupId,
			authorId: OWNER,
			text: "the ferry at nine",
		})
		.returning({ id: chatsMessages.id });
	const search = "/cli/search?q=ferry";
	const around = `/cli/messages/${message?.id}/around`;
	const refused = refusedAs("turn_token", 401);
	expect(await call(dev, { box: dev.credential }, "GET", search)).toEqual(
		refused,
	);
	expect(await call(dev, { box: dev.credential }, "GET", around)).toEqual(
		refused,
	);
	const token = await tokenOf(dev, turnId);
	expect((await call(dev, { token }, "GET", search)).status).toBe(200);
	expect((await call(dev, { token }, "GET", around)).status).toBe(200);
});

test("an ended turn's token and an expired token are refused", async () => {
	const { dev, turnId } = await devWithTurn("function");
	const expired = await tokenOf(dev, turnId, Date.now() - 10 * 60_000);
	const expiredRefusal = refusedAs("unauthorized", 401);
	expect(await routes(dev, { token: expired })).toEqual({
		read: expiredRefusal,
		post: expiredRefusal,
		model: { status: 401, code: "authentication_error" },
		app: expiredRefusal,
	});
	const token = await tokenOf(dev, turnId);
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.id, turnId));
	const ended = refusedAs("no_turn", 403);
	expect(await routes(dev, { token })).toEqual({
		read: ended,
		post: ended,
		model: { status: 403, code: "permission_error" },
		app: ended,
	});
});

test("a Dev taken out of a group stops its turns there, and their tokens read and post nothing more", async () => {
	const { dev } = await devWithTurn("function");
	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Launch",
	});
	const inGroup = { groupId: group.id, devId: dev.devId };
	await owner.chats.addDevToGroup(inGroup);
	const turns = await db
		.insert(chatsTurns)
		.values(
			(["running", "queued"] as const).map((status) => ({
				agentId: dev.devId,
				groupId: group.id,
				prompt: "check",
				userId: OWNER,
				runtime: "function" as const,
				status,
			})),
		)
		.returning({ id: chatsTurns.id });
	const there = { ...dev, groupId: group.id };
	const token = await tokenOf(there, turns[0]?.id ?? "");
	expect((await routes(there, { token })).read.status).toBe(200);

	await owner.chats.removeDevFromGroup(inGroup);

	const refused = refusedAs("forbidden", 403);
	expect(await routes(there, { token })).toEqual({
		read: refused,
		post: refused,
		model: { status: 403, code: "permission_error" },
		app: refused,
	});
	const after = await db
		.select({
			superseded: chatsTurns.superseded,
			stopReason: chatsTurns.stopReason,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.groupId, group.id));
	const cancelled = { superseded: true, stopReason: "cancelled" as const };
	expect(after).toEqual([cancelled, cancelled]);
});

test("a function turn's box still reaches the job-event route with its credential, and nothing else does", async () => {
	const { dev, turnId } = await devWithTurn("function");
	const path = "/jobs/p_1/events";
	expect(await call(dev, { box: dev.credential }, "POST", path, {})).toEqual(
		refusedAs("invalid", 400),
	);
	expect(
		await call(dev, { token: await tokenOf(dev, turnId) }, "POST", path, {}),
	).toEqual(refusedAs("unauthorized", 401));
});

test("a function turn's box can't settle the turn the runner of a box turn settles", async () => {
	const { dev, turnId } = await devWithTurn("function");
	expect(
		await call(
			dev,
			{ box: dev.credential },
			"POST",
			`/cli/turns/${turnId}/settled`,
			{ stopReason: "end_turn", answer: "done" },
		),
	).toEqual(refusedAs("forbidden", 403));
});

test("a turn that runs in the box still acts with the box credential alone", async () => {
	const { dev } = await devWithTurn("box");
	const routesNow = await routes(dev, { box: dev.credential });
	expect(routesNow.read.status).toBe(200);
	expect(routesNow.post.status).toBe(204);
	expect(routesNow.model.status).toBe(200);
	expect(routesNow.app.status).toBe(200);
});

test("a helper's token reads, calls the model and apps while its row in chats.helpers runs, after its turn ended, and never posts or changes", async () => {
	const { dev, turnId } = await devWithTurn("function");
	const [parent] = await db
		.insert(chatsSessions)
		.values({ agentId: dev.devId, groupId: dev.groupId, kind: "chat" })
		.returning();
	const [session] = await db
		.insert(chatsSessions)
		.values({
			agentId: dev.devId,
			groupId: dev.groupId,
			kind: "helper",
			parentSessionId: parent?.id,
		})
		.returning();
	const helperId = session?.id ?? "";
	await db.insert(chatsHelpers).values({
		sessionId: helperId,
		type: "researcher",
		description: "the rent",
		runId: crypto.randomUUID(),
	});
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.id, turnId));
	const { token } = await signTurnToken(keys, {
		turnId,
		agentId: dev.devId,
		groupId: dev.groupId,
		helperId,
	});
	const working = await routes(dev, { token });
	expect(working.read.status).toBe(200);
	expect((await call(dev, { token }, "GET", "/cli/search?q=rent")).status).toBe(
		200,
	);
	expect(working.model.status).toBe(200);
	expect(working.app.status).toBe(200);
	expect(working.post).toEqual(refusedAs("helper", 403));
	for (const [path, body] of [
		["/cli/reply", { text: "hi" }],
		["/cli/messages", { text: "hi" }],
		["/cli/ask", { dev: "other", question: "x" }],
		["/cli/tasks", { title: "x" }],
		["/cli/notifications", { text: "x" }],
	] as const)
		expect(await call(dev, { token }, "POST", path, body)).toEqual(
			refusedAs("helper", 403),
		);
	await db
		.update(chatsHelpers)
		.set({ status: "ended", stopReason: "completed", endedAt: new Date() })
		.where(eq(chatsHelpers.sessionId, helperId));
	expect((await routes(dev, { token })).read).toEqual(
		refusedAs("no_turn", 403),
	);
});
