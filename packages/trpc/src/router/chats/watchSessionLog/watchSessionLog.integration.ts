import { afterAll, beforeAll, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const { db, dbWs } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsSessions,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { verifyAgentSessionTicket } = await import(
	"@superset/shared/usercontent"
);
const { eq, inArray } = await import("drizzle-orm");
const { env } = await import("../../../env");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { watchSessionLog } = await import("./watchSessionLog");

const ORG = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const PEOPLE = [MEMBER, OUTSIDER];
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OTHER_DEV = crypto.randomUUID();
const IDLE_DEV = crypto.randomUUID();
const STRANGER_DEV = crypto.randomUUID();
const OPEN_SESSION = crypto.randomUUID();
const suffix = Date.now();

const callerFor = (userId: string) =>
	createCallerFactory(createTRPCRouter({ watchSessionLog }))(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: ORG },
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
	ownerUserId: MEMBER,
});

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Log Org", slug: `log-org-${suffix}` });
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `log-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values(
		PEOPLE.map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	);
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Logs",
		createdBy: MEMBER,
	});
	await db.insert(chatsGroupMembers).values({ groupId: CHAT, userId: MEMBER });
	await db
		.insert(chatsAgents)
		.values([
			dev(DEV, "Watched"),
			dev(OTHER_DEV, "Other"),
			dev(IDLE_DEV, "Idle"),
			dev(STRANGER_DEV, "Stranger"),
		]);
	await db.insert(chatsGroupAgents).values(
		[DEV, OTHER_DEV, IDLE_DEV].map((agentId) => ({
			groupId: CHAT,
			agentId,
		})),
	);
	await db.insert(chatsSessions).values([
		{ agentId: DEV, groupId: CHAT, generation: 0, archivedAt: new Date() },
		{ id: OPEN_SESSION, agentId: DEV, groupId: CHAT, generation: 1 },
		{ agentId: OTHER_DEV, groupId: CHAT, generation: 0 },
		{ agentId: IDLE_DEV, groupId: CHAT, generation: 0, archivedAt: new Date() },
	]);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, PEOPLE));
	await dbWs.$client.end?.().catch(() => {});
});

test("a member gets a read ticket for the Dev's open session only", async () => {
	const watch = await callerFor(MEMBER).watchSessionLog({
		groupId: CHAT,
		devId: DEV,
	});
	expect(watch?.sessionId).toBe(OPEN_SESSION);
	expect(watch?.url).toContain(`/sessions/${OPEN_SESSION}/stream`);
	expect(
		await verifyAgentSessionTicket(
			env.AGENT_SESSION_SECRET,
			watch?.ticket ?? "",
		),
	).toMatchObject({ sessionId: OPEN_SESSION, scope: "read", userId: MEMBER });
});

test("someone who is not in the chat is refused", async () => {
	expect(
		await code(
			callerFor(OUTSIDER).watchSessionLog({ groupId: CHAT, devId: DEV }),
		),
	).toBe("NOT_FOUND");
});

test("a Dev that is not in the chat is refused", async () => {
	expect(
		await code(
			callerFor(MEMBER).watchSessionLog({ groupId: CHAT, devId: STRANGER_DEV }),
		),
	).toBe("NOT_FOUND");
});

test("a Dev with no open session in the chat gets null", async () => {
	expect(
		await callerFor(MEMBER).watchSessionLog({ groupId: CHAT, devId: IDLE_DEV }),
	).toBeNull();
});
