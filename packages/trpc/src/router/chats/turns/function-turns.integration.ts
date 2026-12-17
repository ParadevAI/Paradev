import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const { db, dbWs } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
let flagOn = true;
stub(posthog, { isFeatureEnabled: () => Promise.resolve(flagOn) });
const {
	chatsMessages,
	chatsQuestions,
	chatsSessions,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { AGENT_FILE_PATTERNS } = await import(
	"@superset/dev-runtime/agentFiles"
);
const { createStepModel } = await import("@superset/dev-runtime/model/step");
const { asc, eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { inlineTurnRuns } = await import("./inline-runs");
const { setChatsTurnRuntime } = await import("./runtime");
const { memoryBoxes } = await import("./scripted");
const { memorySessionLogs } = await import("./session-logs");
const { generateBoxKeys } = await import("./box-tokens");
const keys = generateBoxKeys();

type TurnDeps = import("./engine").TurnDeps;
type StepScript = import("@superset/dev-runtime/model/step").StepScript;
type RolloverLimits = import("@superset/dev-runtime/rollover").RolloverLimits;
type TurnStart = import("./boxes").TurnStart;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const suffix = Date.now();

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

let runs: ReturnType<typeof inlineTurnRuns>;
let deps: TurnDeps;
const woken: string[] = [];
const started: TurnStart[] = [];
const read: { agentId: string; paths: string[] }[] = [];

function testDeps(
	budgetMs: number | undefined,
	updates: number,
	options: {
		script?: Partial<StepScript>;
		rollover?: RolloverLimits;
	} = {},
): TurnDeps {
	const boxes = memoryBoxes();
	return {
		boxes: {
			...boxes,
			wake: (agentId, opts) => {
				woken.push(agentId);
				return boxes.wake(agentId, opts);
			},
			readFiles: (agentId, paths, maxBytes) => {
				read.push({ agentId, paths });
				return boxes.readFiles(agentId, paths, maxBytes);
			},
		},
		runner: {
			start: async (_box, turn) => {
				started.push(turn);
			},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: runs,
		boxKeys: () => keys,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
		functionTurns: {
			...memorySessionLogs(),
			model: (definition) =>
				createStepModel({
					tiers: definition.model.tiers,
					gatewayKey: null,
					script: {
						reply: () => "hi from a step",
						updates,
						...options.script,
					},
				}),
			apiUrl: "http://api.test",
			budgetMs,
			...(options.rollover ? { rollover: options.rollover } : {}),
		},
	};
}

async function thread(groupId: string) {
	const rows = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.groupId, groupId))
		.orderBy(asc(chatsMessages.createdAt));
	return rows.map(
		(row) =>
			`${row.authorAgentId ? "dev" : row.authorId ? "person" : "note"}: ${row.text}`,
	);
}

async function newDev() {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Steps",
		color: "#F2B23E",
		description: "Runs in steps",
	});
	return { groupId: group.id, devId: dev.id };
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Steps Org", slug: `steps-org-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `steps-${suffix}@example.com`,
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
	woken.length = 0;
	started.length = 0;
	read.length = 0;
	runs = inlineTurnRuns(() => deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER]));
	await dbWs.$client.end?.().catch(() => {});
});

test("a function turn starts the box, reads the Dev's files, and replies in one step on the chat's open session", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "hello" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: hello",
		"dev: hi from a step",
	]);
	expect(read).toEqual([{ agentId: devId, paths: AGENT_FILE_PATTERNS }]);
	expect(woken).toEqual([devId]);
	expect(started).toEqual([]);
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId));
	expect(turn).toMatchObject({
		runtime: "function",
		status: "ended",
		steps: 1,
		error: null,
		boxId: expect.stringMatching(/^box_/),
	});
	const sessions = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId));
	expect(sessions).toHaveLength(1);
	expect(sessions[0]).toMatchObject({
		groupId,
		generation: 0,
		archivedAt: null,
	});
});

test("with a 1 ms budget a turn runs several steps and ends done", async () => {
	flagOn = true;
	deps = testDeps(1, 3);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "work on it" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: work on it",
		"dev: Working (1)",
		"dev: Working (2)",
		"dev: Working (3)",
		"dev: hi from a step",
	]);
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId));
	expect(turn?.steps).toBe(5);
	expect(turn).toMatchObject({ status: "ended", error: null });
});

test("a box turn still wakes the box and goes to the runner", async () => {
	flagOn = false;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "hello box" });
	for (let tries = 0; tries < 400 && started.length === 0; tries++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	expect(woken).toEqual([devId]);
	expect(started.map((turn) => turn.text.split("\n").at(-1))).toEqual([
		"hello box",
	]);
	const [turn] = await db
		.select({ runtime: chatsTurns.runtime })
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId));
	expect(turn?.runtime).toBe("box");
});

async function turnsOf(devId: string) {
	return db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId))
		.orderBy(asc(chatsTurns.createdAt));
}

async function questionsIn(groupId: string) {
	return db
		.select()
		.from(chatsQuestions)
		.where(eq(chatsQuestions.groupId, groupId));
}

test("a question ends a function turn as asked, and its answer starts one turn", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			ask: (prompt) =>
				prompt.includes("## New message") ? "Ship today?" : undefined,
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "can we ship" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: can we ship",
		"dev: Ship today?",
	]);
	const [asked] = await questionsIn(groupId);
	if (!asked) throw new Error("the Dev asked nothing");
	expect(asked).toMatchObject({ status: "open", turnWaiting: false });
	expect(await turnsOf(devId)).toMatchObject([
		{ status: "ended", error: null, steps: 1 },
	]);

	await owner.chats.answerQuestion({ questionId: asked.id, answer: "Yes" });
	await runs.idle();
	expect((await thread(groupId)).at(-1)).toBe("dev: hi from a step");
	const turns = await turnsOf(devId);
	expect(turns).toHaveLength(2);
	expect(turns[1]).toMatchObject({
		runtime: "function",
		status: "ended",
		error: null,
	});
	expect(started).toEqual([]);
});

test("a connect card asks the owner, lets the turn end, and connecting starts one turn", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const [running] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			userId: OWNER,
			prompt: "## New message\nlist my issues",
			status: "running",
			runtime: "function",
		})
		.returning();
	if (!running) throw new Error("the turn was not stored");
	const { stepChatActions, CONNECTED } = await import("./chat-actions");
	await stepChatActions({
		agentId: devId,
		groupId,
		userId: OWNER,
		turnId: running.id,
	}).connect?.({
		plugin: "linear",
		connector: "linear",
		connectorLabel: "Linear",
		connectUrl: "https://api.test/connect/linear",
		reason: "not_connected",
		accounts: [],
	});
	const [card] = await questionsIn(groupId);
	if (!card) throw new Error("no connect card");
	expect(card).toMatchObject({
		kind: "select",
		title: "Connect Linear so I can go on",
		options: [{ label: CONNECTED }],
		forUserId: OWNER,
		status: "open",
		turnWaiting: false,
	});
	expect(card.body).toContain("https://api.test/connect/linear");

	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.id, running.id));
	await owner.chats.answerQuestion({ questionId: card.id, answer: CONNECTED });
	await runs.idle();
	expect((await thread(groupId)).at(-1)).toBe("dev: hi from a step");
	expect(await turnsOf(devId)).toHaveLength(2);
});

test("past the limit the session hands over, and the next turn starts from the note", async () => {
	flagOn = true;
	const note = "Handover: the owner likes green tea.";
	deps = testDeps(undefined, 0, {
		script: {
			reply: (prompt) =>
				prompt.includes(note) ? "You like green tea." : "Noted.",
			handover: note,
		},
		rollover: { tokens: 1, windowShare: 1, compactions: 99 },
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "I like green tea" });
	await runs.idle();
	await owner.chats.sendMessage({ groupId, text: "What do I like?" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: I like green tea",
		"dev: Noted.",
		"person: What do I like?",
		"dev: You like green tea.",
	]);
	const sessions = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId))
		.orderBy(asc(chatsSessions.generation));
	expect(
		sessions.map((s) => [s.generation, s.archivedAt !== null, s.handover]),
	).toEqual([
		[0, true, null],
		[1, true, note],
		[2, false, note],
	]);
});
