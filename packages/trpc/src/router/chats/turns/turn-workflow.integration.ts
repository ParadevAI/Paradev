import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import * as workflow from "workflow";
import { stub } from "../../../../test/stub";

stub(await import("../publish"), { publishChats: () => {} });

let settled: Promise<null>;
/** The run fails once it waits for the turn to settle, which no step does. */
let failRun = () => {};
const never = () => new Promise<never>(() => {});
stub(workflow, {
	createHook: ({ token }: { token: string }) =>
		Object.assign(token.includes("settled") ? settled : never(), {
			[Symbol.asyncIterator]: () => ({ next: never }),
		}),
	sleep: () => {
		failRun();
		return never();
	},
	getStepMetadata: () => ({ attempt: 1 }),
});

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsMessages,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { generateBoxKeys } = await import("./box-tokens");
const { setChatsTurnRuntime } = await import("./runtime");
const { memoryBoxes } = await import("./scripted");
const { turnWorkflow } = await import("./turn-workflow");

type TurnDeps = import("./engine").TurnDeps;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
const keys = generateBoxKeys();

async function queuedTurn() {
	const [turn] = await db
		.insert(chatsTurns)
		.values({ agentId: DEV, groupId: CHAT, prompt: "go", startedBy: "notice" })
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	return turn.id;
}

const stateOf = async (turnId: string) => {
	const [[turn], [dev], notes] = await Promise.all([
		db
			.select({ status: chatsTurns.status, error: chatsTurns.error })
			.from(chatsTurns)
			.where(eq(chatsTurns.id, turnId)),
		db
			.select({ status: chatsAgents.status })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, DEV)),
		db
			.select({ text: chatsMessages.text })
			.from(chatsMessages)
			.where(eq(chatsMessages.groupId, CHAT)),
	]);
	return { turn, dev: dev?.status, notes: notes.map((note) => note.text) };
};

function failsWith(error: Error, onStart: (turnId: string) => unknown) {
	settled = new Promise((_, reject) => {
		failRun = () => reject(error);
	});
	setChatsTurnRuntime({
		boxes: memoryBoxes(),
		runner: {
			start: async (_box: unknown, turn: { turnId: string }) => {
				await onStart(turn.turnId);
			},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: { free: async () => {}, idleStop: async () => {} },
		boxKeys: () => keys,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
	} as unknown as TurnDeps);
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Failed Org", slug: `failed-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `failed-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Failed",
		createdBy: OWNER,
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		name: "Fern",
		color: "#F2B23E",
		ownerUserId: OWNER,
	});
});

beforeEach(async () => {
	await db.delete(chatsMessages).where(eq(chatsMessages.groupId, CHAT));
	await db.delete(chatsTurns).where(eq(chatsTurns.agentId, DEV));
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("a turn whose run fails outside a step ends with an error, and its Dev is free", async () => {
	failsWith(new Error("the event log is damaged"), () => {});
	const turnId = await queuedTurn();
	await expect(turnWorkflow(turnId)).rejects.toThrow(
		"the event log is damaged",
	);
	expect(await stateOf(turnId)).toEqual({
		turn: { status: "ended", error: "its run stopped" },
		dev: "idle",
		notes: ["Fern couldn't reply: its run stopped"],
	});
});

test("a turn that settled before its run failed ends with no error", async () => {
	failsWith(new Error("the event log is damaged"), (turnId) =>
		db
			.update(chatsTurns)
			.set({ settledAt: new Date() })
			.where(eq(chatsTurns.id, turnId)),
	);
	const turnId = await queuedTurn();
	await expect(turnWorkflow(turnId)).rejects.toThrow();
	expect(await stateOf(turnId)).toEqual({
		turn: { status: "ended", error: null },
		dev: "idle",
		notes: [],
	});
});

test("a second run that finds the turn's hooks taken leaves the turn to the first", async () => {
	failsWith(
		Object.assign(new Error("in use"), { name: "HookConflictError" }),
		() => {},
	);
	const turnId = await queuedTurn();
	await expect(turnWorkflow(turnId)).rejects.toThrow("in use");
	expect((await stateOf(turnId)).turn).toEqual({
		status: "running",
		error: null,
	});
});
