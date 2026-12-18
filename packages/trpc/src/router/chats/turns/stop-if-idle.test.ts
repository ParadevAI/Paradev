import { beforeEach, expect, spyOn, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import { chatsAgents, chatsJobs } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { stopIfIdle, type TurnDeps, type TurnRuns } from "./engine";
import { memoryBoxes } from "./scripted";

const AGENT = crypto.randomUUID();
const NOW = new Date("2026-12-16T12:00:00Z");
const IDLE_MS = 10 * 60_000;

let jobs: { id: string; kind: string }[] = [];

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
			: [];

const tx = {
	select: () => ({
		from: (table: unknown) => ({
			where: () => ({
				for: async () => rowsOf(table),
				limit: async () => rowsOf(table),
			}),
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

test.each([
	"shell",
	"helper",
])("a box with a running %s job is not stopped", async (kind) => {
	jobs = [{ id: "job_1", kind }];
	expect(await idleStop()).toEqual({ stopped: false, stopCalls: 0 });
});
