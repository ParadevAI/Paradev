import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsMessages,
	chatsQuestions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { and, eq, isNull } = await import("drizzle-orm");
const { claimTurn, finishTurn, functionTurnInput } = await import(
	"../../turns/engine"
);
const { askQuestion } = await import("../../turns/questions");
const { memoryBoxes } = await import("../../turns/scripted");
const { openThread } = await import("../threads");
const { JOIN_MS } = await import("./attention");

type TurnDeps = import("../../turns/engine").TurnDeps;
type TurnRow = typeof chatsTurns.$inferSelect;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const DEV = crypto.randomUUID();
const suffix = Date.now();
let GROUP = "";
let started: string[] = [];
let ahead = 0;

const deps = {
	boxes: memoryBoxes(),
	turnRuns: {
		start: async (turnId: string) => {
			started.push(turnId);
			return { outcome: async () => ({ cancelled: true as const }) };
		},
		idleStop: async () => {},
		settled: async () => {},
		free: async () => {},
		watchJob: async () => {},
		runHelper: async () => {},
		agentsEnded: async () => {},
	},
	flags: { isFeatureEnabled: async () => true },
	idleTimeoutMs: 60_000,
	now: () => new Date(Date.now() + ahead),
} as unknown as TurnDeps;

beforeAll(async () => {
	await db.insert(organizations).values({
		id: ORG,
		name: "Attention",
		slug: `attention-${suffix}`,
	});
	await db.insert(users).values({
		id: OWNER,
		name: "Alice",
		email: `attention-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		ownerUserId: OWNER,
		name: "Scout",
		color: "#F2B23E",
	});
});

beforeEach(async () => {
	started = [];
	ahead = 0;
	GROUP = crypto.randomUUID();
	await db.insert(chatsGroups).values({
		id: GROUP,
		organizationId: ORG,
		kind: "group",
		title: "Home",
	});
	await db.insert(chatsGroupMembers).values({ groupId: GROUP, userId: OWNER });
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

/** A thread of the Dev with a turn that runs in it. */
async function working(
	title: string,
	values: Partial<typeof chatsTurns.$inferInsert> = {},
) {
	const { thread } = await openThread(
		{ groupId: GROUP, title, agentId: DEV, createdBy: OWNER },
		{ authorId: OWNER, text: title },
	);
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: GROUP,
			threadId: thread.id,
			userId: OWNER,
			startedBy: "message",
			prompt: title,
			runtime: "function",
			status: "running",
			startedAt: new Date(),
			settledAt: new Date(),
			...values,
		})
		.returning();
	if (!turn) throw new Error("no turn");
	return { thread, turn };
}

/** What the turn's Dev reads, once its run claimed it. */
async function inputOf(turnId: string | undefined) {
	expect(await claimTurn(deps, turnId ?? "")).toMatchObject({ kind: "run" });
	const input = await functionTurnInput(deps, turnId ?? "");
	return typeof input === "object" ? (input?.text ?? "") : "";
}

const ask = (turn: TurnRow, title: string) =>
	askQuestion(
		{
			turnId: turn.id,
			agentId: DEV,
			groupId: GROUP,
			threadId: turn.threadId,
			userId: OWNER,
		},
		{
			kind: "select",
			title,
			body: "",
			options: [{ label: "Joint" }, { label: "Mine" }],
			parts: [],
			allowOther: false,
			placeholder: "",
		},
		{ turnWaiting: false },
	);

const finish = (turnId: string) =>
	finishTurn(deps, turnId, { timedOut: false });

const answered = (threadId: string) =>
	db
		.update(chatsQuestions)
		.set({ status: "answered", answer: "Joint", answeredBy: OWNER })
		.where(eq(chatsQuestions.threadId, threadId));

const mainTurns = () =>
	db
		.select()
		.from(chatsTurns)
		.where(and(eq(chatsTurns.groupId, GROUP), isNull(chatsTurns.threadId)));

/** A thread's turn whose event the Dev reported as told. */
async function told(title: string, note: string) {
	const automationRunId = crypto.randomUUID();
	const made = await working(title, {
		startedBy: "automation",
		automationRunId,
	});
	await db.insert(chatsMessages).values({
		groupId: GROUP,
		threadId: made.thread.id,
		authorAgentId: DEV,
		text: title,
		automationRunId,
		eventStatus: "told",
		eventNote: note,
	});
	return made;
}

test("two threads that need a person give one turn in the main chat, with a link to each", async () => {
	const rent = await working("Pay the rent");
	await ask(rent.turn, "Which account?");
	await finish(rent.turn.id);
	const support = await told("Refund for Sam", "Sam wants a refund of 40");
	await finish(support.turn.id);
	await finish(support.turn.id);

	const [turn, ...more] = await mainTurns();
	expect(more).toEqual([]);
	expect(started).toEqual([turn?.id as string]);
	expect(turn).toMatchObject({ startedBy: "notice", userId: OWNER });

	expect(await claimTurn(deps, turn?.id ?? "")).toEqual({ kind: "wait" });
	ahead = JOIN_MS + 1_000;
	const input = await inputOf(turn?.id);
	expect(input).toContain("## Threads that need a person");
	const lines = input.split("\n").filter((line) => line.startsWith("- "));
	expect(lines).toHaveLength(2);
	expect(lines[0]).toMatch(
		new RegExp(
			`^- \\[Pay the rent\\]\\(\\S+/chats/${GROUP}/threads/${rent.thread.id}\\): asks Alice: Which account\\? \\(Joint \\| Mine\\)$`,
		),
	);
	expect(lines[1]).toContain(`/threads/${support.thread.id})`);
	expect(lines[1]).toEndWith(": Sam wants a refund of 40");
});

test("an event that a running turn took and reported as told reaches the main chat with that turn", async () => {
	const { thread, turn } = await working("Refunds", { startedBy: "notice" });
	const automationRunId = crypto.randomUUID();
	await db.insert(chatsMessages).values({
		groupId: GROUP,
		threadId: thread.id,
		authorAgentId: DEV,
		text: "Refund for Sam",
		automationRunId,
		eventStatus: "told",
		eventNote: "Sam wants a refund of 40",
	});
	await db.insert(chatsTurns).values({
		agentId: DEV,
		groupId: GROUP,
		threadId: thread.id,
		startedBy: "automation",
		prompt: "Refund for Sam",
		runtime: "function",
		status: "running",
		startedAt: new Date(),
		automationRunId,
		joinedTurnId: turn.id,
	});
	await finish(turn.id);
	ahead = JOIN_MS + 1_000;
	const input = await inputOf(started[0]);
	const lines = input.split("\n").filter((line) => line.startsWith("- "));
	expect(lines).toHaveLength(1);
	expect(lines[0]).toEndWith(
		`/threads/${thread.id}): Sam wants a refund of 40`,
	);
});

test("an ending after the main chat's turn began gets a turn of its own", async () => {
	const first = await working("First");
	await ask(first.turn, "A?");
	await finish(first.turn.id);
	ahead = JOIN_MS + 1_000;
	await claimTurn(deps, started[0] ?? "");
	const second = await working("Second");
	await ask(second.turn, "B?");
	await finish(second.turn.id);
	expect(await mainTurns()).toHaveLength(2);
	expect(started).toHaveLength(2);
});

test("nothing is said when no person is needed, or when each was answered before the turn began", async () => {
	const quiet = await working("Quiet");
	await finish(quiet.turn.id);
	expect(await mainTurns()).toEqual([]);

	const rent = await working("Pay the rent");
	await ask(rent.turn, "Which account?");
	await finish(rent.turn.id);
	await answered(rent.thread.id);
	const support = await told("Refund for Sam", "Sam wants a refund of 40");
	await finish(support.turn.id);
	await db.insert(chatsMessages).values({
		groupId: GROUP,
		threadId: support.thread.id,
		authorId: OWNER,
		text: "I refunded it",
	});
	ahead = JOIN_MS + 1_000;
	expect(await claimTurn(deps, started[0] ?? "")).toEqual({
		kind: "done",
		outcome: { cancelled: true },
	});
	const [turn] = await mainTurns();
	expect(turn).toMatchObject({
		status: "ended",
		superseded: true,
		error: null,
	});
	const notes = await db
		.select()
		.from(chatsMessages)
		.where(
			and(eq(chatsMessages.groupId, GROUP), isNull(chatsMessages.threadId)),
		);
	expect(notes).toEqual([]);
});
