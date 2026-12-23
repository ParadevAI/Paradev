import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
let debugFlag = false;
stub(posthog, {
	isFeatureEnabled: (flag: string) =>
		Promise.resolve(flag === "devs-debug-view" ? debugFlag : true),
});
const {
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsMessages,
	chatsSessions,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { verifyAgentSessionTicket } = await import(
	"@superset/shared/usercontent"
);
const { inArray } = await import("drizzle-orm");
const { env } = await import("../../../env");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { chatsRouter } = await import("../chats");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { generateBoxKeys } = await import("../turns/box-tokens");

const ORG = crypto.randomUUID();
const OTHER_ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const ADMIN = crypto.randomUUID();
const ADMIN_OUTSIDE_CHAT = crypto.randomUUID();
const LEFT = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER, OUTSIDER, ADMIN, ADMIN_OUTSIDE_CHAT, LEFT];
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
const IDLE_DEV = crypto.randomUUID();
const STRANGER_DEV = crypto.randomUUID();
const GROUP_DEV = crypto.randomUUID();
const ORPHAN_DEV = crypto.randomUUID();
const OPEN_SESSION = crypto.randomUUID();
const BOX_TURN = crypto.randomUUID();
const TRACE = { model: "claude-sonnet-5-5", updates: [{ sessionUpdate: "x" }] };
const suffix = Date.now();

const callerFor = (userId: string, organizationId = ORG) =>
	createCallerFactory(createTRPCRouter({ chats: chatsRouter }))(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: organizationId },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	);

const code = (call: Promise<unknown>) =>
	call.then(
		() => "OK",
		(error: { code?: string }) => error.code,
	);

const dev = (id: string, name: string) => ({
	id,
	organizationId: ORG,
	kind: "custom" as const,
	name,
	color: "#F2B23E",
	ownerUserId: OWNER,
});

const boxKeys = generateBoxKeys();
const runningBox = {
	boxes: {
		status: async () => ({ id: "box_1", url: "https://box.test" }),
	},
	boxKeys: () => boxKeys,
};

beforeAll(async () => {
	await db.insert(organizations).values([
		{ id: ORG, name: "Debug Org", slug: `debug-org-${suffix}` },
		{ id: OTHER_ORG, name: "Other Org", slug: `debug-other-${suffix}` },
	]);
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `debug-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values([
		...[OWNER, MEMBER, OUTSIDER].map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
		...[
			{ userId: ADMIN, role: "admin" },
			{ userId: ADMIN_OUTSIDE_CHAT, role: "owner" },
		].map((member) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			...member,
			createdAt: new Date(),
		})),
		{
			id: crypto.randomUUID(),
			organizationId: OTHER_ORG,
			userId: OWNER,
			role: "member",
			createdAt: new Date(),
		},
	]);
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Debug",
		createdBy: OWNER,
	});
	await db.insert(chatsGroupMembers).values([
		{ groupId: CHAT, userId: OWNER },
		{ groupId: CHAT, userId: MEMBER },
		{ groupId: CHAT, userId: ADMIN },
		{ groupId: CHAT, userId: LEFT },
	]);
	await db.insert(chatsAgents).values([
		dev(DEV, "Watched"),
		dev(IDLE_DEV, "Idle"),
		dev(STRANGER_DEV, "Stranger"),
		{ ...dev(ORPHAN_DEV, "Orphan"), ownerUserId: LEFT },
		{
			...dev(GROUP_DEV, "Group's"),
			kind: "group" as const,
			ownerUserId: null,
			groupId: CHAT,
		},
	]);
	await db.insert(chatsGroupAgents).values(
		[DEV, IDLE_DEV, GROUP_DEV, ORPHAN_DEV].map((agentId) => ({
			groupId: CHAT,
			agentId,
		})),
	);
	await db.insert(chatsSessions).values([
		{ agentId: DEV, groupId: CHAT, kind: "chat", archivedAt: new Date() },
		{ id: OPEN_SESSION, agentId: DEV, groupId: CHAT, kind: "chat" },
		{ agentId: IDLE_DEV, groupId: CHAT, kind: "chat", archivedAt: new Date() },
	]);
	await db.insert(chatsTurns).values({
		id: BOX_TURN,
		agentId: DEV,
		groupId: CHAT,
		status: "running",
		runtime: "box",
		trace: TRACE,
	});
});

beforeEach(() => {
	debugFlag = false;
	setChatsTurnRuntime(null);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db
		.delete(organizations)
		.where(inArray(organizations.id, [ORG, OTHER_ORG]));
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

const debugCalls = (userId: string, organizationId = ORG) => {
	const debug = callerFor(userId, organizationId).chats.debug;
	return {
		enabled: () => debug.enabled(),
		sessionLog: () => debug.sessionLog({ groupId: CHAT, devId: DEV }),
		watchToken: () => debug.watchToken({ groupId: CHAT, devId: DEV }),
		turnTrace: () => debug.turnTrace({ turnId: BOX_TURN }),
	};
};

test("every debug procedure refuses the Dev's owner while the flag is off", async () => {
	setChatsTurnRuntime(runningBox as never);
	for (const call of Object.values(debugCalls(OWNER))) {
		expect(await code(call())).toBe("FORBIDDEN");
	}
});

test("with the flag on, a member who is not the Dev's owner is refused", async () => {
	debugFlag = true;
	setChatsTurnRuntime(runningBox as never);
	const { sessionLog, watchToken, turnTrace } = debugCalls(MEMBER);
	for (const call of [sessionLog, watchToken, turnTrace]) {
		expect(await code(call())).toBe("FORBIDDEN");
	}
});

test("with the flag on, someone who is not in the chat hears not found", async () => {
	debugFlag = true;
	const { sessionLog, turnTrace } = debugCalls(OUTSIDER);
	for (const call of [sessionLog, turnTrace]) {
		expect(await code(call())).toBe("NOT_FOUND");
	}
});

test("the flag on in another organization does not open this one's chats", async () => {
	debugFlag = true;
	const { sessionLog, turnTrace } = debugCalls(OWNER, OTHER_ORG);
	for (const call of [sessionLog, turnTrace]) {
		expect(await code(call())).toBe("NOT_FOUND");
	}
});

test("with the flag on, the Dev's owner gets the debug view", async () => {
	debugFlag = true;
	setChatsTurnRuntime(runningBox as never);
	const debug = debugCalls(OWNER);
	expect(await debug.enabled()).toBe(true);

	const watch = await debug.sessionLog();
	expect(watch?.sessionId).toBe(OPEN_SESSION);
	expect(watch?.url).toContain(`/sessions/${OPEN_SESSION}/stream`);
	expect(
		await verifyAgentSessionTicket(
			env.AGENT_SESSION_SECRET,
			watch?.ticket ?? "",
		),
	).toMatchObject({ sessionId: OPEN_SESSION, scope: "debug", userId: OWNER });

	expect(await debug.watchToken()).toMatchObject({
		acpUrl: "wss://box.test/acp",
		sessionId: CHAT,
	});
	expect(await debug.turnTrace()).toEqual(TRACE);
});

test("the owner's session log is null for a Dev with no open session, and a Dev not in the chat is not found", async () => {
	debugFlag = true;
	const debug = callerFor(OWNER).chats.debug;
	expect(await debug.sessionLog({ groupId: CHAT, devId: IDLE_DEV })).toBeNull();
	expect(
		await code(debug.sessionLog({ groupId: CHAT, devId: STRANGER_DEV })),
	).toBe("NOT_FOUND");
});

test("the deprecated watchToken serves the owner with the flag on, and says CONFLICT to everyone else in the chat", async () => {
	setChatsTurnRuntime(runningBox as never);
	const watch = (userId: string) =>
		callerFor(userId).chats.watchToken({ groupId: CHAT, devId: DEV });
	expect(await code(watch(OWNER))).toBe("CONFLICT");
	debugFlag = true;
	expect(await code(watch(MEMBER))).toBe("CONFLICT");
	expect(await code(watch(OUTSIDER))).toBe("NOT_FOUND");
	expect(await watch(OWNER)).toMatchObject({
		acpUrl: "wss://box.test/acp",
		sessionId: CHAT,
	});
});

test("watchSessionLog is gone: it never shipped, and the debug view replaces it", async () => {
	debugFlag = true;
	const chats = callerFor(OWNER).chats as unknown as {
		watchSessionLog: (input: unknown) => Promise<unknown>;
	};
	expect(await code(chats.watchSessionLog({ groupId: CHAT, devId: DEV }))).toBe(
		"NOT_FOUND",
	);
});

test("message details carry no trace for anyone: it is the owner's debug view", async () => {
	debugFlag = true;
	const [message] = await db
		.insert(chatsMessages)
		.values({
			groupId: CHAT,
			authorAgentId: DEV,
			text: "Done.",
			turnId: BOX_TURN,
		})
		.returning({ id: chatsMessages.id });
	if (!message) throw new Error("no message");
	const details = await callerFor(OWNER).chats.messageDetails({
		messageId: message.id,
	});
	expect(details.turn?.id).toBe(BOX_TURN);
	expect(details.turn?.trace).toBeNull();
});

test("with the flag on, an organization admin in the chat opens the debug view of a Dev no owner can use", async () => {
	debugFlag = true;
	const log = (userId: string, devId: string) =>
		code(callerFor(userId).chats.debug.sessionLog({ groupId: CHAT, devId }));
	expect(await log(ADMIN, GROUP_DEV)).toBe("OK");
	expect(await log(ADMIN, ORPHAN_DEV)).toBe("OK");
	expect(await log(MEMBER, GROUP_DEV)).toBe("FORBIDDEN");
	expect(await log(MEMBER, ORPHAN_DEV)).toBe("FORBIDDEN");
	expect(await log(ADMIN_OUTSIDE_CHAT, GROUP_DEV)).toBe("NOT_FOUND");
});

test("an organization admin is refused the debug view of a Dev whose owner is still in the organization", async () => {
	debugFlag = true;
	expect(
		await code(
			callerFor(ADMIN).chats.debug.sessionLog({ groupId: CHAT, devId: DEV }),
		),
	).toBe("FORBIDDEN");
});
