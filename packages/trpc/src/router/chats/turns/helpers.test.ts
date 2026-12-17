import { beforeEach, expect, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import { chatsJobs, chatsSessions, chatsTurns } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import type { TurnDeps } from "./engine";
import type { HelperRun } from "./helper-flow";
import {
	endHelper,
	helperId,
	MAX_RUNNING_HELPERS,
	messageHelper,
	NOTICE_REPORT_MAX,
	runHelperStep,
	startHelper,
	stopIdleDev,
} from "./helpers";
import { memoryBoxes } from "./scripted";

const AGENT = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const PARENT = {
	agentId: AGENT,
	groupId: GROUP,
	sessionId: crypto.randomUUID(),
	turnId: crypto.randomUUID(),
	userId: null,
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
					if (key === "values" || key === "set")
						writes.push({ table: from, fields: args[0] as never });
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
	update: (table: unknown) => query(table),
};
stub(db, fakeDb);
stub(dbWs, { transaction: (run: (tx: unknown) => unknown) => run(fakeDb) });

let runs: HelperRun[];
let idleStops: string[];
let startedTurns: string[];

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
			idleStop: async (agentId: string) => {
				idleStops.push(agentId);
			},
			start: async (turnId: string) => {
				startedTurns.push(turnId);
				return { outcome: async () => ({ cancelled: true as const }) };
			},
		},
		flags: { isFeatureEnabled: async () => true },
		now: () => new Date("2026-12-17T12:00:00Z"),
	} as unknown as TurnDeps;
}

/** The writes besides the sweep for lost helpers that starting and messaging make first. */
const stored = () => writes.filter((write) => write.fields.status !== "lost");

const workingHelpers = (n: number) => (table: unknown, fields: object) =>
	table === chatsJobs && "n" in fields ? [{ n }] : [];

beforeEach(() => {
	rows = () => [];
	writes = [];
	runs = [];
	idleStops = [];
	startedTurns = [];
});

test(`a helper past ${MAX_RUNNING_HELPERS} working is refused with an error the model reads, and nothing starts`, async () => {
	rows = workingHelpers(MAX_RUNNING_HELPERS);
	await expect(
		startHelper(await deps(), PARENT, {
			name: "scout",
			prompt: "Find the rent",
			toolCallId: "call-1",
		}),
	).rejects.toThrow(`You have ${MAX_RUNNING_HELPERS} helpers working`);
	expect(stored()).toEqual([]);
	expect(runs).toEqual([]);
});

test("a helper under the limit gets its session and running job, and one run; the same call again starts no second", async () => {
	rows = workingHelpers(MAX_RUNNING_HELPERS - 1);
	const input = { name: "scout", prompt: "Find the rent", toolCallId: "c-1" };
	const { id } = await startHelper(await deps(), PARENT, input);
	expect(id).toBe(helperId(PARENT.sessionId, "c-1"));
	expect(stored()).toEqual([
		{
			table: chatsSessions,
			fields: {
				id,
				agentId: AGENT,
				groupId: GROUP,
				parentSessionId: PARENT.sessionId,
				name: "scout",
			},
		},
		{
			table: chatsJobs,
			fields: {
				id,
				agentId: AGENT,
				groupId: GROUP,
				turnId: PARENT.turnId,
				kind: "helper",
			},
		},
	]);
	expect(runs).toMatchObject([
		{ sessionId: id, name: "scout", prompt: "Find the rent" },
	]);

	rows = (table) => (table === chatsSessions ? [{ id }] : []);
	expect(await startHelper(await deps(), PARENT, input)).toEqual({ id });
	expect(runs).toHaveLength(1);
});

test("a helper still working on its last message is refused more work", async () => {
	const id = helperId(PARENT.sessionId, "c-1");
	rows = (table, fields) =>
		table === chatsSessions
			? [{ id, name: "scout" }]
			: table === chatsJobs && "status" in fields
				? [{ status: "running" }]
				: [];
	await expect(
		messageHelper(await deps(), PARENT, { id, prompt: "And the bills?" }),
	).rejects.toThrow("still working on its last message");
	expect(runs).toEqual([]);
});

const run: HelperRun = {
	agentId: AGENT,
	groupId: GROUP,
	sessionId: helperId(PARENT.sessionId, "c-1"),
	name: "scout",
	turnId: crypto.randomUUID(),
	parentTurnId: PARENT.turnId,
	userId: null,
	prompt: "Find the rent",
	startedAt: "2026-12-17T11:00:00Z",
};

test("a helper's end tells its chat in a notice turn, with its report cut to the limit, and schedules the idle stop", async () => {
	rows = (table) =>
		table === chatsJobs
			? [{ id: run.sessionId }]
			: table === chatsTurns
				? [{ id: "notice-1" }]
				: [];
	await endHelper(await deps(true), run, {
		answer: "x".repeat(NOTICE_REPORT_MAX + 50),
	});
	const notice = writes.find((write) => write.table === chatsTurns);
	const prompt = String(notice?.fields.prompt);
	expect(prompt).toContain(`Your helper "scout" (id ${run.sessionId})`);
	expect(prompt).toContain("x".repeat(NOTICE_REPORT_MAX));
	expect(prompt).not.toContain("x".repeat(NOTICE_REPORT_MAX + 1));
	expect(startedTurns).toEqual(["notice-1"]);
	expect(idleStops).toEqual([AGENT]);
});

test("a helper that fails sends a notice with the error", async () => {
	rows = (table) =>
		table === chatsJobs
			? [{ id: run.sessionId }]
			: table === chatsTurns
				? [{ id: "notice-1" }]
				: [];
	await endHelper(await deps(true), run, { error: "the model failed" });
	const notice = writes.find((write) => write.table === chatsTurns);
	expect(String(notice?.fields.prompt)).toContain(
		`Your helper "scout" (id ${run.sessionId}) failed: the model failed.`,
	);
});

test("a helper ended from outside, with its chat or Dev, sends no notice", async () => {
	await endHelper(await deps(true), run, { answer: "Rent is 1200." });
	expect(writes.filter((write) => write.table === chatsTurns)).toEqual([]);
	expect(startedTurns).toEqual([]);
	expect(idleStops).toEqual([]);
});

test("a helper job that no run took is lost: the Dev hears so in a notice, and the idle stop waits for that notice's turn", async () => {
	rows = (table) =>
		table === chatsJobs
			? [{ id: run.sessionId, groupId: GROUP, turnId: PARENT.turnId }]
			: table === chatsSessions
				? [{ id: run.sessionId, name: "scout" }]
				: table === chatsTurns
					? [{ id: "notice-1", userId: null }]
					: [];
	expect(await stopIdleDev(await deps(true), AGENT)).toBe(false);
	expect(writes.find((write) => write.table === chatsJobs)?.fields).toEqual({
		status: "lost",
		endedAt: new Date("2026-12-17T12:00:00Z"),
	});
	const notice = writes.find((write) => write.table === chatsTurns);
	expect(String(notice?.fields.prompt)).toContain(
		`Your helper "scout" (id ${run.sessionId}) failed: its work never started.`,
	);
	expect(startedTurns).toEqual(["notice-1"]);
});

test("a helper's run takes its job at its first step, and a job already lost is not taken", async () => {
	const helperDeps = { ...(await deps()), functionTurns: {} } as TurnDeps;
	expect(await runHelperStep(helperDeps, run, 0, 1)).toEqual({
		state: "superseded",
	});
	expect(
		writes
			.filter((write) => write.table === chatsJobs)
			.map((w) => Object.keys(w.fields)),
	).toEqual([["claimedAt"]]);
});
