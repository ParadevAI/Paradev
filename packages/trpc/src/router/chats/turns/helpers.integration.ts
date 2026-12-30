import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsHelpers,
	chatsSessions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { helperResultEntry, helperResultKey } = await import(
	"@superset/dev-runtime/subagents"
);
const { and, eq } = await import("drizzle-orm");
const { helperTasks } = await import("./helper-tasks");
const { memoryBoxes } = await import("./scripted");
const { memorySessionLogs } = await import("./session-logs");
const {
	endHelper,
	MAX_BACKGROUND_HELPERS,
	MAX_IN_TURN_HELPERS,
	messageHelper,
	runHelperStep,
	startHelper,
	subagentActions,
	waitedHelpers,
} = await import("./helpers");

type TurnDeps = import("./engine").TurnDeps;
type HelperRun = import("./helper-flow").HelperRun;

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
let now = new Date("2026-12-17T12:00:00Z");
let runs: HelperRun[] = [];
let ended: string[] = [];
let notices: string[] = [];
let parent: Parameters<typeof startHelper>[1];

const deps = {
	boxes: memoryBoxes(),
	functionTurns: memorySessionLogs(),
	turnRuns: {
		start: async (turnId: string) => {
			notices.push(turnId);
			return { outcome: async () => ({ cancelled: true as const }) };
		},
		idleStop: async () => {},
		runHelper: async (run: HelperRun) => {
			runs.push(run);
		},
		agentsEnded: async (turnId: string) => {
			ended.push(turnId);
		},
		watchJob: async () => {},
	},
	flags: { isFeatureEnabled: async () => true },
	now: () => now,
} as unknown as TurnDeps;

const helperOf = async (id: string) => {
	const [helper] = await db
		.select()
		.from(chatsHelpers)
		.where(eq(chatsHelpers.sessionId, id));
	return helper;
};

const logOf = (id: string) =>
	(deps.functionTurns as NonNullable<TurnDeps["functionTurns"]>).sessionLog(id);

let calls = 0;
const startOne = (fields: { background?: boolean; name?: string } = {}) =>
	startHelper(deps, parent, {
		toolCallId: `call-${++calls}`,
		type: "researcher",
		description: "the rent",
		...(fields.name ? { name: fields.name } : {}),
		prompt: "Task: Find the rent",
		background: fields.background ?? true,
	});

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Helpers", slug: `helpers-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `helpers-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db
		.insert(chatsGroups)
		.values({ id: GROUP, organizationId: ORG, kind: "group", title: "H" });
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		ownerUserId: OWNER,
		name: "Dev",
		color: "#F2B23E",
	});
	const [session] = await db
		.insert(chatsSessions)
		.values({ agentId: DEV, groupId: GROUP, kind: "chat" })
		.returning({ id: chatsSessions.id });
	const [turn] = await db
		.insert(chatsTurns)
		.values({ agentId: DEV, groupId: GROUP, runtime: "function", prompt: "x" })
		.returning({ id: chatsTurns.id });
	parent = {
		agentId: DEV,
		groupId: GROUP,
		threadId: null,
		sessionId: session?.id ?? "",
		turnId: turn?.id ?? "",
		userId: OWNER,
		canBackground: true,
	};
});

beforeEach(async () => {
	await db
		.delete(chatsSessions)
		.where(
			and(eq(chatsSessions.agentId, DEV), eq(chatsSessions.kind, "helper")),
		);
	runs = [];
	ended = [];
	notices = [];
	now = new Date("2026-12-17T12:00:00Z");
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

const claim = (id: string) =>
	db
		.update(chatsHelpers)
		.set({ claimedAt: now })
		.where(eq(chatsHelpers.sessionId, id));

test("a stopped helper that is messaged runs once: its old run neither goes on nor closes the new run's row", async () => {
	const { id } = await startOne();
	const [old] = runs;
	if (!old) throw new Error("no run");
	await claim(id);
	const host = helperTasks(deps, {
		agentId: DEV,
		groupId: GROUP,
		threadId: null,
		turnId: parent.turnId,
		sessionId: parent.sessionId,
	});
	expect(await host.stop(id)).toEqual({});
	expect(
		await messageHelper(deps, parent, {
			toolCallId: "send-1",
			id,
			message: "Do X instead",
			background: true,
		}),
	).toBe("started");

	expect(await runHelperStep(deps, old, 1, 1)).toEqual({
		state: "superseded",
	});
	await endHelper(deps, old, { answer: "The old task's result" });
	await endHelper(deps, old, { cancelled: true });
	expect(await helperOf(id)).toMatchObject({
		status: "running",
		runId: runs[1]?.turnId,
	});
	expect(await logOf(id).readStep(helperResultKey(old.turnId))).toEqual([]);
	expect(notices).toEqual([]);
});

test("a lost helper that is messaged runs once: its late run does not take the new run's row", async () => {
	const { id } = await startOne();
	const [late] = runs;
	if (!late) throw new Error("no run");
	now = new Date(now.getTime() + 3 * 60_000);
	expect(
		await messageHelper(deps, parent, {
			toolCallId: "send-1",
			id,
			message: "Go on",
			background: true,
		}),
	).toBe("started");
	expect(await runHelperStep(deps, late, 0, 1)).toEqual({
		state: "superseded",
	});
	expect(await helperOf(id)).toMatchObject({
		status: "running",
		claimedAt: null,
	});
});

/** Helpers as rows alone: `waiting` ones are kept in the parent turn. */
async function helperRows(
	n: number,
	fields: {
		waiting?: boolean;
		startedAt?: Date;
		turnId?: string;
		claimed?: boolean;
	} = {},
) {
	const ids = Array.from({ length: n }, () => crypto.randomUUID());
	await db.insert(chatsSessions).values(
		ids.map((id) => ({
			id,
			agentId: DEV,
			groupId: GROUP,
			kind: "helper" as const,
			parentSessionId: parent.sessionId,
		})),
	);
	await db.insert(chatsHelpers).values(
		ids.map((id, i) => ({
			sessionId: id,
			type: "researcher" as const,
			description: "the rent",
			waitingTurnId: fields.waiting ? (fields.turnId ?? parent.turnId) : null,
			runId: crypto.randomUUID(),
			startedAt: new Date((fields.startedAt ?? now).getTime() + i),
			claimedAt: fields.claimed === false ? null : now,
		})),
	);
	return ids;
}

/** A helper's run ended as its end leaves it: its result in its log, then its row closed. */
async function end(id: string) {
	const helper = await helperOf(id);
	if (!helper) throw new Error("no helper");
	await logOf(id).append({
		stepKey: helperResultKey(helper.runId),
		turnId: helper.runId,
		transcript: [
			helperResultEntry({ answer: "Rent is 1200.", steps: 1 }, null, now),
		],
	});
	await db
		.update(chatsHelpers)
		.set({ status: "ended", stopReason: "completed", endedAt: now })
		.where(eq(chatsHelpers.sessionId, id));
}

test(`helpers kept in turns count toward the Dev's ${MAX_BACKGROUND_HELPERS} in the background`, async () => {
	await helperRows(MAX_IN_TURN_HELPERS, { waiting: true });
	await helperRows(MAX_BACKGROUND_HELPERS - MAX_IN_TURN_HELPERS);
	await expect(startOne()).rejects.toThrow(
		`${MAX_BACKGROUND_HELPERS} agents are working in the background already`,
	);
	expect(runs).toEqual([]);
});

test("a turn's helpers move to the background only while there is room there, and the turn waits for the rest", async () => {
	const threeMinutesAgo = new Date(now.getTime() - 3 * 60_000);
	const busy = await helperRows(MAX_BACKGROUND_HELPERS - 1);
	const kept = await helperRows(2, {
		waiting: true,
		startedAt: threeMinutesAgo,
	});
	expect(await waitedHelpers(deps, parent.turnId, kept)).toBeNull();
	expect((await helperOf(kept[0] ?? ""))?.waitingTurnId).toBeNull();
	expect((await helperOf(kept[1] ?? ""))?.waitingTurnId).toBe(parent.turnId);

	await end(busy[0] ?? "");
	await end(kept[1] ?? "");
	const parts = await waitedHelpers(deps, parent.turnId, kept);
	expect(parts?.[0]).toContain("moved to the background");
	expect(parts?.[1]).toStartWith("Rent is 1200.");
});

test("an agent call cut off by a step that stopped finds its helper, and whether the turn waits for it", async () => {
	const actions = subagentActions(deps, parent);
	await startOne({ background: false });
	await startOne();
	expect(await actions.findStarted?.(`call-${calls - 1}`)).toMatchObject({
		inTurn: true,
	});
	expect(await actions.findStarted?.(`call-${calls}`)).toMatchObject({
		inTurn: false,
	});
	expect(await actions.findStarted?.("call-none")).toBeNull();
});

test("a turn whose helper's run never started gets that helper's end at once, in the turn and not as a notice", async () => {
	const [question] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: GROUP,
			runtime: "function",
			prompt: "q",
			parentTurnId: parent.turnId,
			startedBy: "ask",
		})
		.returning({ id: chatsTurns.id });
	const turnId = question?.id ?? "";
	const ids = await helperRows(1, {
		waiting: true,
		turnId,
		claimed: false,
		startedAt: new Date(now.getTime() - 3 * 60_000),
	});
	const parts = await waitedHelpers(deps, turnId, ids);
	expect(parts?.[0]).toContain("Lost: its run never started");
	expect(notices).toEqual([]);
});

const promptOf = async (turnId: string) => {
	const [turn] = await db
		.select({ prompt: chatsTurns.prompt })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn?.prompt ?? "";
};

test("a message a helper had no step left to read comes back with its end, in its notice or its turn", async () => {
	const tell = (id: string) =>
		messageHelper(deps, parent, {
			toolCallId: `send-${id}`,
			id,
			message: "Also check the bills",
			background: true,
		});
	const { id } = await startOne();
	const [run] = runs;
	if (!run) throw new Error("no run");
	await claim(id);
	expect(await tell(id)).toBe("queued");
	await endHelper(deps, run, { answer: "Rent is 1200." });
	const [notice] = notices;
	expect(await promptOf(notice ?? "")).toContain(
		"It ended before it read your message:\n- Also check the bills",
	);

	const kept = await startOne({ background: false });
	const keptRun = runs.at(-1);
	if (!keptRun) throw new Error("no run");
	await claim(kept.id);
	expect(await tell(kept.id)).toBe("queued");
	await endHelper(deps, keptRun, { answer: "Rent is 1200." });
	expect(ended).toEqual([parent.turnId]);
	const [part] = (await waitedHelpers(deps, parent.turnId, [kept.id])) ?? [];
	expect(part).toContain(
		"It ended before it read your message:\n- Also check the bills",
	);
});

test("a helper's end retried after its row closed still sends its notice, and a stopped helper's sends none", async () => {
	const { id } = await startOne();
	const [run] = runs;
	if (!run) throw new Error("no run");
	await claim(id);
	await end(id);
	await endHelper(deps, run, { answer: "Rent is 1200." });
	expect(notices).toHaveLength(1);
	expect(await promptOf(notices[0] ?? "")).toContain(
		"<result>Rent is 1200.</result>",
	);

	const stopped = await startOne();
	const stoppedRun = runs.at(-1);
	if (!stoppedRun) throw new Error("no run");
	await db
		.update(chatsHelpers)
		.set({ status: "ended", stopReason: "stopped", endedAt: now })
		.where(eq(chatsHelpers.sessionId, stopped.id));
	await endHelper(deps, stoppedRun, { answer: "Rent is 1200." });
	expect(notices).toHaveLength(1);
});

test("a message to a running helper and to an ended one reaches it through its log, once per call", async () => {
	const { id } = await startOne();
	const [run] = runs;
	if (!run) throw new Error("no run");
	await claim(id);
	const tell = (toolCallId: string, message: string) =>
		messageHelper(deps, parent, {
			toolCallId,
			id,
			message,
			background: true,
		});
	expect(await tell("send-1", "Also the bills")).toBe("queued");
	expect(await tell("send-1", "Also the bills")).toBe("queued");
	expect(await logOf(id).unread()).toMatchObject([{ text: "Also the bills" }]);

	await endHelper(deps, run, { answer: "Rent is 1200.", steps: 2 });
	expect(await helperOf(id)).toMatchObject({
		status: "ended",
		stopReason: "completed",
	});
	expect(
		(await logOf(id).readStep(helperResultKey(run.turnId)))[0]?.entry,
	).toMatchObject({ data: { answer: "Rent is 1200.", steps: 2 } });

	expect(await tell("send-2", "Now the water bill")).toBe("started");
	expect(runs.at(-1)).toMatchObject({ sessionId: id, prompt: "" });
	expect(await logOf(id).unread()).toMatchObject([
		{ text: "Now the water bill" },
	]);
});
