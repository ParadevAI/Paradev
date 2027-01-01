import { afterAll, beforeAll, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const { chatsAgents, chatsGroups, chatsSessions, organizations, users } =
	await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { turnSessions } = await import("./turnTrace");

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OLD = crypto.randomUUID();
const RAN_IN = crypto.randomUUID();
const LATER = crypto.randomUUID();
const at = (minute: number) => new Date(Date.UTC(2026, 11, 16, 12, minute));

beforeAll(async () => {
	const suffix = Date.now();
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Trace Org", slug: `trace-org-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `trace-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Traces",
		createdBy: OWNER,
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		name: "Traced",
		color: "#F2B23E",
		ownerUserId: OWNER,
	});
	await db.insert(chatsSessions).values([
		{
			id: OLD,
			agentId: DEV,
			groupId: CHAT,
			kind: "chat",
			createdAt: at(0),
			archivedAt: at(5),
		},
		{
			id: RAN_IN,
			agentId: DEV,
			groupId: CHAT,
			kind: "chat",
			previousSessionId: OLD,
			createdAt: at(5),
			archivedAt: at(20),
		},
		{
			id: LATER,
			agentId: DEV,
			groupId: CHAT,
			kind: "chat",
			previousSessionId: RAN_IN,
			createdAt: at(20),
		},
	]);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("a turn reads the sessions that were open while it ran", async () => {
	expect(
		await turnSessions({
			id: crypto.randomUUID(),
			agentId: DEV,
			groupId: CHAT,
			threadId: null,
			runtime: "function",
			trace: null,
			createdAt: at(9),
			startedAt: at(10),
			endedAt: at(12),
		}),
	).toEqual([RAN_IN]);
});

test("a turn across a rollover reads both sessions, newest first", async () => {
	expect(
		await turnSessions({
			id: crypto.randomUUID(),
			agentId: DEV,
			groupId: CHAT,
			threadId: null,
			runtime: "function",
			trace: null,
			createdAt: at(15),
			startedAt: at(15),
			endedAt: at(25),
		}),
	).toEqual([LATER, RAN_IN]);
});
