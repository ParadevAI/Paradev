import { beforeEach, expect, spyOn, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import { chatsAgents, chatsHelpers, chatsJobs } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { stopIfIdle, type TurnDeps, type TurnRuns } from "./engine";
import { memoryBoxes } from "./scripted";

const AGENT = crypto.randomUUID();
const NOW = new Date("2026-12-16T12:00:00Z");
const IDLE_MS = 10 * 60_000;

let jobs: { id: string }[] = [];
let helpers: { id: string }[] = [];

const rowsOf = (table: unknown) =>
	table === chatsAgents
		? [
				{
					id: AGENT,
					status: "idle",
					lastActiveAt: new Date(NOW.getTime() - IDLE_MS),
				},
			]
		: table === chatsJobs
			? jobs
			: table === chatsHelpers
				? helpers
				: [];

const filtered = (table: unknown) => ({
	where: () => ({
		for: async () => rowsOf(table),
		limit: async () => rowsOf(table),
	}),
});

const tx = {
	select: () => ({
		from: (table: unknown) => ({
			...filtered(table),
			innerJoin: () => filtered(table),
		}),
	}),
	update: () => ({ set: () => ({ where: async () => {} }) }),
};

stub(dbWs, { transaction: (run: (t: typeof tx) => unknown) => run(tx) });
stub(db, {
	select: () => ({
		from: () => ({
			where: () =>
				Object.assign(Promise.resolve([]), { orderBy: async () => [] }),
		}),
	}),
});

beforeEach(() => {
	jobs = [];
	helpers = [];
});

async function idleStop() {
	const boxes = memoryBoxes();
	await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
	const stop = spyOn(boxes, "stop");
	const deps = {
		boxes,
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: { wakeQueued: async () => true } as Partial<TurnRuns> as TurnRuns,
		idleTimeoutMs: IDLE_MS,
		now: () => NOW,
	} as Partial<TurnDeps> as TurnDeps;
	const stopped = await stopIfIdle(deps, AGENT);
	return { stopped, stopCalls: stop.mock.calls.length };
}

test("a box with nothing running is stopped after the idle timeout", async () => {
	expect(await idleStop()).toEqual({ stopped: true, stopCalls: 1 });
});

test("a box with a running shell job is not stopped", async () => {
	jobs = [{ id: "job_1" }];
	expect(await idleStop()).toEqual({ stopped: false, stopCalls: 0 });
});

test("a box with a running helper is not stopped", async () => {
	helpers = [{ id: crypto.randomUUID() }];
	expect(await idleStop()).toEqual({ stopped: false, stopCalls: 0 });
});
