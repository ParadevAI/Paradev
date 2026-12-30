import { beforeEach, expect, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import {
	chatsAgents,
	chatsHelpers,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import {
	helperResultEntry,
	helperResultKey,
} from "@superset/dev-runtime/subagents";
import { stub } from "../../../../test/stub";
import type { TurnDeps } from "./engine";
import type { HelperRun } from "./helper-flow";
import {
	endHelper,
	helperId,
	MAX_BACKGROUND_HELPERS,
	MAX_IN_TURN_HELPERS,
	messageHelper,
	runHelperStep,
	startHelper,
	stopIdleDev,
	waitedHelpers,
} from "./helpers";
import { memoryBoxes } from "./scripted";
import { memorySessionLogs } from "./session-logs";

const AGENT = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const PARENT = {
	agentId: AGENT,
	groupId: GROUP,
	threadId: null,
	sessionId: crypto.randomUUID(),
	turnId: crypto.randomUUID(),
	userId: null,
	canBackground: true,
};

type Rows = (table: unknown, fields: Record<string, unknown>) => unknown[];
let rows: Rows;
let writes: { table: unknown; fields: Record<string, unknown> }[];

/** A query that records what it writes and, awaited, answers with `rows`. */
function query(table: unknown, fields: Record<string, unknown> = {}) {
	let from = table;
	const chain: unknown = new Proxy(
		{},
		{
			get(_, key) {
				if (key === "then") {
					const answer = Promise.resolve(rows(from, fields));
					return answer.then.bind(answer);
				}
				return (...args: unknown[]) => {
					if (key === "from") from = args[0];
					if (key === "values" || key === "set") {
						writes.push({ table: from, fields: args[0] as never });
						fields = { ...fields, ...(args[0] as object) };
					}
					return chain;
				};
			},
		},
	);
	return chain;
}

const fakeDb = {
	select: (fields?: Record<string, unknown>) => query(null, fields),
	insert: (table: unknown) => query(table),
	update: (table: unknown) => query(table, { update: true }),
};
stub(db, fakeDb);
stub(dbWs, { transaction: (run: (tx: unknown) => unknown) => run(fakeDb) });

let runs: HelperRun[];
let agentsEnded: string[];
let idleStops: string[];
let startedTurns: string[];
let logs: ReturnType<typeof memorySessionLogs>;

async function deps(boxUp = false) {
	const boxes = memoryBoxes();
	if (boxUp)
		await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
	return {
		boxes,
		turnRuns: {
			runHelper: async (run: HelperRun) => {
				runs.push(run);
			},
			agentsEnded: async (turnId: string) => {
				agentsEnded.push(turnId);
			},
			idleStop: async (agentId: string) => {
				idleStops.push(agentId);
			},
			start: async (turnId: string) => {
				startedTurns.push(turnId);
				return { outcome: async () => ({ cancelled: true as const }) };
			},
		},
		flags: { isFeatureEnabled: async () => true },
		functionTurns: logs,
		now: () => new Date("2026-12-17T12:00:00Z"),
	} as unknown as TurnDeps;
}

/** The writes besides the sweep for lost helpers that starting and messaging make first. */
const stored = () =>
	writes.filter((write) => write.fields.stopReason !== "lost");

const workingHelpers = (n: number) => (table: unknown, fields: object) =>
	table === chatsHelpers && "n" in fields ? [{ n }] : [];

const NOW = new Date("2026-12-17T12:00:00Z");
const RUN_ID = crypto.randomUUID();
type HelperRow = typeof chatsHelpers.$inferSelect;
const helperRow = (fields: Partial<HelperRow> = {}): HelperRow => ({
	sessionId: helperId(PARENT.sessionId, "c-1"),
	type: "researcher",
	name: "scout",
	description: "the rent",
	userId: null,
	waitingTurnId: null,
	status: "running",
	stopReason: null,
	runId: RUN_ID,
	claimedAt: NOW,
	startedAt: new Date(NOW.getTime() - 20_000),
	endedAt: null,
	...fields,
});

/** The rows a closed helper's end reads: this run's row, its parent session, and the notice turn. */
const closedRows =
	(helper: HelperRow, turn: Partial<typeof chatsTurns.$inferSelect> = {}) =>
	(table: unknown, fields: Record<string, unknown>) =>
		table === chatsHelpers
			? fields.update
				? [helper]
				: [{ status: "running" }]
			: table === chatsSessions
				? [{ parentSessionId: null }]
				: table === chatsTurns
					? [{ id: "notice-1", userId: null, status: "running", ...turn }]
					: table === chatsAgents && fields.idleStopAt
						? [{ id: AGENT }]
						: [];

const noticeOf = () =>
	String(writes.find((write) => write.table === chatsTurns)?.fields.prompt);

beforeEach(() => {
	logs = memorySessionLogs();
	rows = () => [];
	writes = [];
	runs = [];
	agentsEnded = [];
	idleStops = [];
	startedTurns = [];
});

const start = (fields: { background?: boolean; toolCallId?: string } = {}) => ({
	toolCallId: fields.toolCallId ?? "c-1",
	type: "researcher",
	description: "the rent",
	name: "scout",
	prompt: "Task: Find the rent",
	background: fields.background ?? true,
});

test(`past ${MAX_BACKGROUND_HELPERS} in the background, or ${MAX_IN_TURN_HELPERS} in a turn, a helper is refused with an error the model reads, and nothing starts`, async () => {
	rows = workingHelpers(MAX_BACKGROUND_HELPERS);
	await expect(startHelper(await deps(), PARENT, start())).rejects.toThrow(
		`${MAX_BACKGROUND_HELPERS} agents are working in the background already`,
	);
	rows = workingHelpers(MAX_IN_TURN_HELPERS);
	await expect(
		startHelper(await deps(), PARENT, start({ background: false })),
	).rejects.toThrow(`${MAX_IN_TURN_HELPERS} agents are working in this turn`);
	expect(stored()).toEqual([]);
	expect(runs).toEqual([]);
});

test("a helper under the limit gets its session and running row, and one run with its type and budget; the same call again starts no second", async () => {
	rows = workingHelpers(MAX_IN_TURN_HELPERS - 1);
	const { id } = await startHelper(
		await deps(),
		PARENT,
		start({ background: false }),
	);
	expect(id).toBe(helperId(PARENT.sessionId, "c-1"));
	expect(stored()).toEqual([
		{
			table: chatsSessions,
			fields: {
				id,
				agentId: AGENT,
				groupId: GROUP,
				threadId: null,
				kind: "helper",
				parentSessionId: PARENT.sessionId,
			},
		},
		{
			table: chatsHelpers,
			fields: {
				sessionId: id,
				type: "researcher",
				name: "scout",
				description: "the rent",
				userId: null,
				waitingTurnId: PARENT.turnId,
				startedAt: NOW,
				runId: runs[0]?.turnId,
			},
		},
	]);
	expect(runs).toMatchObject([
		{
			sessionId: id,
			type: "researcher",
			prompt: "Task: Find the rent",
			budget: { steps: 60, timeMs: 25 * 60_000 },
		},
	]);

	rows = (table, fields) =>
		table === chatsHelpers && "id" in fields ? [{ id }] : [];
	expect(await startHelper(await deps(), PARENT, start())).toEqual({ id });
	expect(runs).toHaveLength(1);
});

test("a message to a working helper and to an ended one goes into its log, once per call; the ended one takes it as its next run", async () => {
	let helper = helperRow();
	rows = (table, fields) =>
		table === chatsHelpers && !fields.update && !("n" in fields)
			? [helper]
			: [];
	const id = helper.sessionId;
	const log = logs.sessionLog(id);
	const send = (message: string, toolCallId: string) =>
		deps().then((d) =>
			messageHelper(d, PARENT, {
				toolCallId,
				id,
				message,
				background: true,
			}),
		);
	expect(await send("Only by the beach", "m-1")).toBe("queued");
	expect(await send("Only by the beach", "m-1")).toBe("queued");
	expect((await log.unread()).map((m) => m.text)).toEqual([
		"Only by the beach",
	]);
	expect(runs).toEqual([]);

	await log.markRead((await log.unread()).map((m) => m.id));
	helper = helperRow({ status: "ended", stopReason: "completed" });
	expect(await send("Now the bills", "m-2")).toBe("started");
	expect(runs).toMatchObject([{ sessionId: id, prompt: "" }]);
	expect((await log.unread()).map((m) => m.text)).toEqual(["Now the bills"]);
	expect(
		stored().find((write) => write.table === chatsHelpers)?.fields,
	).toMatchObject({
		status: "running",
		stopReason: null,
		runId: runs[0]?.turnId,
	});
});

const run: HelperRun = {
	agentId: AGENT,
	groupId: GROUP,
	sessionId: helperId(PARENT.sessionId, "c-1"),
	type: "researcher",
	turnId: RUN_ID,
	parentTurnId: PARENT.turnId,
	userId: null,
	prompt: "Task: Find the rent",
	startedAt: "2026-12-17T11:59:40Z",
	budget: { steps: 60, timeMs: 25 * 60_000 },
};

test("a background helper's end tells its chat in a task notification with its result and usage, and schedules the idle stop", async () => {
	rows = closedRows(
		helperRow({ status: "ended", stopReason: "completed", endedAt: NOW }),
	);
	await endHelper(await deps(true), run, { answer: "Rent is 1200.", steps: 3 });
	const prompt = noticeOf();
	expect(prompt).toContain(
		`<task-id>${run.sessionId}</task-id>\n<task-type>agent</task-type>\n<status>completed</status>\n<summary>Agent "the rent" finished</summary>\n<result>Rent is 1200.</result>\n<usage>3 steps, 20 s</usage>`,
	);
	expect(prompt).not.toContain("Work you ran in the background ended");
	expect(startedTurns).toEqual(["notice-1"]);
	expect(idleStops).toEqual([AGENT]);
	expect(
		writes.find((write) => write.table === chatsHelpers)?.fields,
	).toMatchObject({ status: "ended", stopReason: "completed" });
	const [kept] = await logs
		.sessionLog(run.sessionId)
		.readStep(helperResultKey(run.turnId));
	expect(kept?.entry).toMatchObject({
		data: { answer: "Rent is 1200.", steps: 3 },
	});
});

test("a helper stopped by its limit keeps what it had so far, and its notice says send_message lets it go on", async () => {
	rows = closedRows(
		helperRow({ status: "ended", stopReason: "limit", endedAt: NOW }),
	);
	await endHelper(await deps(true), run, {
		error: "Stopped after 60 steps",
		answer: "Rent so far: 1200 in the centre.",
		steps: 60,
	});
	expect(
		writes.find((write) => write.table === chatsHelpers)?.fields,
	).toMatchObject({ status: "ended", stopReason: "limit" });
	const prompt = noticeOf();
	expect(prompt).toContain(
		'<summary>Agent "the rent" failed: it reached its limit of steps or time. `send_message` to it lets it go on with everything it did</summary>',
	);
	expect(prompt).toContain(
		"What it had so far:\nRent so far: 1200 in the centre.",
	);
});

test("a helper its turn waits for wakes that turn and sends no notice", async () => {
	rows = closedRows(
		helperRow({
			status: "ended",
			stopReason: "completed",
			waitingTurnId: PARENT.turnId,
		}),
		{ settledAt: null, superseded: false },
	);
	await endHelper(await deps(true), run, { answer: "Rent is 1200." });
	expect(agentsEnded).toEqual([PARENT.turnId]);
	expect(startedTurns).toEqual([]);
});

test("a helper ended from outside, with task_stop, its chat or its Dev, sends no notice", async () => {
	await endHelper(await deps(true), run, { answer: "Rent is 1200." });
	expect(writes.filter((write) => write.table === chatsTurns)).toEqual([]);
	expect(startedTurns).toEqual([]);
	expect(idleStops).toEqual([]);
});

test("a helper that no run took is lost: the Dev hears so in a notice, and the idle stop waits for that notice's turn", async () => {
	rows = (table, fields) =>
		table === chatsHelpers && fields.update
			? [helperRow({ status: "ended", stopReason: "lost", claimedAt: null })]
			: table === chatsSessions
				? [{ id: run.sessionId, groupId: GROUP }]
				: table === chatsTurns
					? [{ id: "notice-1", userId: null }]
					: [];
	expect(await stopIdleDev(await deps(true), AGENT)).toBe(false);
	expect(writes.find((write) => write.table === chatsHelpers)?.fields).toEqual({
		status: "ended",
		stopReason: "lost",
		endedAt: NOW,
	});
	expect(noticeOf()).toContain(
		'<summary>Agent "the rent" didn\'t finish: its run never started</summary>\n<result>What it did is kept: `send_message` to scout picks it up again.</result>',
	);
	expect(startedTurns).toEqual(["notice-1"]);
});

test("a turn's helpers: none while one works, their results once each ended", async () => {
	const waiting = { waitingTurnId: PARENT.turnId };
	let helpers = [helperRow(waiting)];
	rows = (table, fields) =>
		table === chatsHelpers
			? fields.update
				? helpers.map(({ sessionId }) => ({ id: sessionId }))
				: helpers.map((row) => ({ row, agentId: AGENT }))
			: [];
	const d = await deps();
	expect(await waitedHelpers(d, PARENT.turnId, [run.sessionId])).toBeNull();

	helpers = [
		helperRow({
			...waiting,
			status: "ended",
			stopReason: "completed",
			endedAt: NOW,
		}),
	];
	await logs.sessionLog(run.sessionId).append({
		stepKey: helperResultKey(RUN_ID),
		turnId: RUN_ID,
		transcript: [
			helperResultEntry({ answer: "Rent is 1200.", steps: 2 }, null, NOW),
		],
	});
	expect(await waitedHelpers(d, PARENT.turnId, [run.sessionId])).toEqual([
		`Rent is 1200.\n\n(agent scout (${run.sessionId}): 2 steps, 20 s; \`send_message\` to it for a follow-up)`,
	]);
});

test("a helper's run takes its row at its first step, and a helper already lost is not taken", async () => {
	expect(await runHelperStep(await deps(), run, 0, 1)).toEqual({
		state: "superseded",
	});
	expect(
		writes
			.filter((write) => write.table === chatsHelpers)
			.map((w) => Object.keys(w.fields)),
	).toEqual([["claimedAt"]]);
});
