import { afterAll, beforeAll, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsSessions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { and, eq } = await import("drizzle-orm");
const { memoryBoxes } = await import("./scripted");
const { memorySessionLogs } = await import("./session-logs");
const { openSession } = await import("./sessions");
const { startHelper } = await import("./helpers");

type TurnDeps = import("./engine").TurnDeps;

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();

const deps = {
	boxes: memoryBoxes(),
	functionTurns: memorySessionLogs(),
	turnRuns: { runHelper: async () => {} },
	flags: { isFeatureEnabled: async () => true },
} as unknown as TurnDeps;

async function refusal(write: Promise<unknown>): Promise<string | undefined> {
	try {
		await write;
	} catch (error) {
		const failure = error as {
			constraint?: string;
			cause?: { constraint?: string };
		};
		return failure.cause?.constraint ?? failure.constraint;
	}
	return undefined;
}

beforeAll(async () => {
	const suffix = Date.now();
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Sessions", slug: `sessions-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `sessions-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db
		.insert(chatsGroups)
		.values({ id: GROUP, organizationId: ORG, kind: "group", title: "S" });
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		ownerUserId: OWNER,
		name: "Dev",
		color: "#F2B23E",
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("a Dev has one open session in a chat: two opens at once share it, and a second open row is refused", async () => {
	const [first, second] = await Promise.all([
		openSession(DEV, { groupId: GROUP, threadId: null }),
		openSession(DEV, { groupId: GROUP, threadId: null }),
	]);
	expect(second.id).toBe(first.id);
	expect(
		await refusal(
			db
				.insert(chatsSessions)
				.values({ agentId: DEV, groupId: GROUP, kind: "chat" }),
		),
	).toBe("sessions_one_open_chat_idx");
	expect(
		await db
			.select({ id: chatsSessions.id })
			.from(chatsSessions)
			.where(
				and(eq(chatsSessions.agentId, DEV), eq(chatsSessions.kind, "chat")),
			),
	).toEqual([{ id: first.id }]);
});

test("a helper's session is made once per tool call, and only a helper has a parent", async () => {
	const session = await openSession(DEV, { groupId: GROUP, threadId: null });
	const [turn] = await db
		.insert(chatsTurns)
		.values({ agentId: DEV, groupId: GROUP, runtime: "function" })
		.returning({ id: chatsTurns.id });
	const parent = {
		agentId: DEV,
		groupId: GROUP,
		threadId: null,
		sessionId: session.id,
		turnId: turn?.id ?? "",
		userId: OWNER,
		canBackground: true,
	};
	const input = {
		toolCallId: "call-once",
		type: "researcher",
		description: "the rent",
		prompt: "Task: Find the rent",
		background: true,
	};
	const [first, second] = await Promise.all([
		startHelper(deps, parent, input),
		startHelper(deps, parent, input),
	]);
	expect(second).toEqual(first);
	expect(
		await db
			.select({
				kind: chatsSessions.kind,
				parent: chatsSessions.parentSessionId,
			})
			.from(chatsSessions)
			.where(eq(chatsSessions.parentSessionId, session.id)),
	).toEqual([{ kind: "helper", parent: session.id }]);

	const row = { agentId: DEV, groupId: GROUP };
	expect(
		await refusal(
			db.insert(chatsSessions).values({
				...row,
				id: first.id,
				kind: "helper",
				parentSessionId: session.id,
			}),
		),
	).toBe("sessions_pkey");
	expect(
		await refusal(db.insert(chatsSessions).values({ ...row, kind: "helper" })),
	).toBe("sessions_kind_parent_check");
	expect(
		await refusal(
			db.insert(chatsSessions).values({
				...row,
				kind: "chat",
				parentSessionId: session.id,
			}),
		),
	).toBe("sessions_kind_parent_check");
});
