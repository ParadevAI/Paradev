import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsSessions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { keepTurnTrace, turnSessions } = await import("./turnTrace");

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
			generation: 0,
			createdAt: at(0),
			archivedAt: at(5),
		},
		{
			id: RAN_IN,
			agentId: DEV,
			groupId: CHAT,
			generation: 1,
			createdAt: at(5),
			archivedAt: at(20),
		},
		{
			id: LATER,
			agentId: DEV,
			groupId: CHAT,
			generation: 2,
			createdAt: at(20),
		},
	]);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await dbWs.$client.end?.().catch(() => {});
});

test("a turn reads the sessions that were open while it ran", async () => {
	expect(
		await turnSessions({
			id: crypto.randomUUID(),
			agentId: DEV,
			groupId: CHAT,
			triggerId: null,
			runtime: "function",
			trace: null,
			createdAt: at(9),
			startedAt: at(10),
			endedAt: at(12),
		}),
	).toEqual([RAN_IN]);
});

test("a kept trace is stored on the turn once", async () => {
	const [turn] = await db
		.insert(chatsTurns)
		.values({ agentId: DEV, groupId: CHAT, runtime: "function" })
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	const first = { model: "claude-sonnet-5-5", updates: [] };
	await keepTurnTrace(turn.id, first);
	await keepTurnTrace(turn.id, { model: "other", updates: [] });
	const [row] = await db
		.select({ trace: chatsTurns.trace })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turn.id));
	expect(row?.trace).toEqual(first);
});
