import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const { db, dbWs } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
let flagOn = true;
stub(posthog, { isFeatureEnabled: () => Promise.resolve(flagOn) });
const {
	chatsMessages,
	chatsSessions,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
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
			sessionLog: memorySessionLogs(),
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
	runs = inlineTurnRuns(() => deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER]));
	await dbWs.$client.end?.().catch(() => {});
});

test("a function turn replies in one step on the chat's open session, and no box starts", async () => {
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
	expect(woken).toEqual([]);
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
		boxId: null,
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
