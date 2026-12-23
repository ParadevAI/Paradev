import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { rmSync } from "node:fs";
import { dirname } from "node:path";
import { db } from "@superset/db/client";
import type { chatsJobs } from "@superset/db/schema";
import { createBoxClient } from "@superset/dev-runtime/boxClient";
import { localBox } from "@superset/dev-runtime/localBox";
import { stub } from "../../../../test/stub";
import type { TurnDeps } from "./engine";
import {
	checkJob,
	endJob,
	jobNotice,
	jobOutputTail,
	runJobWatch,
} from "./job-watch";
import { memoryBoxes } from "./scripted";

type JobRow = typeof chatsJobs.$inferSelect;

const AGENT = crypto.randomUUID();
const SESSION = crypto.randomUUID();
const STARTED = new Date("2026-12-16T09:30:00Z");
const job = (fields: Partial<JobRow> = {}): JobRow => ({
	id: "6b0f7a52-3a4f-4b55-9a52-1e0f3f5d8c11",
	agentId: AGENT,
	groupId: crypto.randomUUID(),
	turnId: null,
	kind: "shell",
	status: "running",
	exitCode: null,
	startedAt: STARTED,
	endedAt: null,
	sessionId: SESSION,
	description: "the build",
	lifeMs: 30 * 60_000,
	stopReason: null,
	notices: 0,
	noticesSince: null,
	...fields,
});

let row: JobRow;
const closed: Partial<JobRow>[] = [];
let dropped = 0;

stub(db, {
	select: () => ({ from: () => ({ where: async () => [row] }) }),
	update: () => ({
		set: (fields: Partial<JobRow>) => ({
			where: async () => {
				closed.push(fields);
			},
		}),
	}),
	insert: () => ({
		values: () => ({
			returning: async () => {
				throw new Error("the database is down");
			},
		}),
	}),
	delete: () => ({
		where: async () => {
			dropped++;
		},
	}),
});

beforeEach(() => {
	dropped = 0;
	row = job();
	closed.length = 0;
});

const box = localBox();
afterAll(() =>
	rmSync(dirname(box.dirs.agent), { recursive: true, force: true }),
);
const client = createBoxClient({
	box: async () => box.commands,
	apiUrl: "http://127.0.0.1:1",
});

async function awake() {
	const boxes = memoryBoxes({ commands: () => box.commands });
	await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
	return {
		boxes,
		boxApiUrl: "http://127.0.0.1:1",
	} as Partial<TurnDeps> as TurnDeps;
}

async function ran(command: string, maxRuntimeMs?: number) {
	const { jobId } = await client.exec({
		callId: crypto.randomUUID(),
		sessionId: SESSION,
		command,
		...(maxRuntimeMs ? { maxRuntimeMs } : {}),
	});
	for (let fromOffset = 0; ; ) {
		const out = await client.output({
			sessionId: SESSION,
			jobId,
			fromOffset,
			waitMs: 5_000,
		});
		if (out.status !== "running") return jobId;
		fromOffset = out.nextOffset;
	}
}

test("with the box's event lost, a job's end is still found within 5 minutes", async () => {
	for (const endsAt of [3_000, 7 * 60_000 + 13_000, 3 * 3_600_000]) {
		let now = 0;
		let foundAt = -1;
		await runJobWatch({
			untilEvent: async (ms) => {
				now += ms;
				return false;
			},
			check: async () => (now >= endsAt ? "ended" : "running"),
			end: async () => {
				foundAt = now;
			},
		});
		expect(foundAt - endsAt).toBeLessThanOrEqual(5 * 60_000);
	}
});

test("a stopped box is not started to ask: its job is lost", async () => {
	const boxes = memoryBoxes();
	const wake = spyOn(boxes, "wake");

	expect(
		await checkJob({ boxes } as Partial<TurnDeps> as TurnDeps, AGENT, row.id),
	).toBe("ended");

	expect(wake).not.toHaveBeenCalled();
	expect(closed).toMatchObject([{ status: "lost", exitCode: null }]);
});

test("a job that a new box does not know is lost", async () => {
	row = job({ id: await ran("echo before") });
	rmSync(box.dirs.temp, { recursive: true, force: true });

	expect(await checkJob(await awake(), AGENT, row.id)).toBe("ended");

	expect(closed).toMatchObject([{ status: "lost", exitCode: null }]);
});

test("with its exit never posted, the backup poll finds the job ended in the box and records its exit code", async () => {
	row = job({ id: await ran("exit 3") });

	expect(await checkJob(await awake(), AGENT, row.id)).toBe("ended");

	expect(closed).toMatchObject([{ status: "failed", exitCode: 3 }]);
});

test("a job past its time limit is recorded as timed out, not as an exit", async () => {
	row = job({ id: await ran("sleep 30", 200) });

	expect(await checkJob(await awake(), AGENT, row.id)).toBe("ended");

	expect(closed).toMatchObject([{ status: "timed_out" }]);
});

test("a job still running in the box stays running", async () => {
	const { jobId } = await client.exec({
		callId: crypto.randomUUID(),
		sessionId: SESSION,
		command: "sleep 30",
	});
	row = job({ id: jobId });
	try {
		expect(await checkJob(await awake(), AGENT, row.id)).toBe("running");
		expect(closed).toEqual([]);
	} finally {
		await client.kill({ sessionId: SESSION, jobId });
	}
});

test("a job's notice is a task notification: how it ended, its output file and last lines", () => {
	const done = jobNotice(job({ status: "done", exitCode: 0 }), "a\nb\n");
	expect(done).toContain(
		`<task-id>${row.id}</task-id>\n<task-type>shell</task-type>`,
	);
	expect(done).toContain(
		`<summary>Command "the build" exited with code 0</summary>\n<output-file>/tmp/dev-jobs/sessions/${SESSION}/${row.id}.log</output-file>\n<result>a\nb</result>`,
	);
	expect(jobNotice(job({ status: "timed_out" }))).toContain(
		'Command "the build" was stopped after its 30 min limit',
	);
	expect(
		jobNotice(
			job({ kind: "monitor", status: "killed", stopReason: "flooded" }),
		),
	).toContain(
		'Monitor "the build" was stopped: more than 30 notices in an hour',
	);
	expect(jobNotice(job({ status: "lost" }))).toContain("<status>lost</status>");
});

test("a job's end whose idle stop cannot be scheduled still ends, so no retry sends its notice again", async () => {
	row = job({ status: "killed", endedAt: STARTED });
	const deps = {
		turnRuns: {
			idleStop: async () => {
				throw new Error("no runs");
			},
		} as Partial<TurnDeps["turnRuns"]> as TurnDeps["turnRuns"],
	} as Partial<TurnDeps> as TurnDeps;
	await expect(endJob(deps, AGENT, row.id)).resolves.toBeUndefined();
});

test("a job's notice shows the real end of a large output", async () => {
	const id = await ran(
		"head -c 3000000 /dev/zero | tr '\\0' a; echo; echo the-real-end",
	);

	const tail = await jobOutputTail(await awake(), {
		agentId: AGENT,
		id,
		sessionId: SESSION,
	});

	expect(tail?.endsWith("a\nthe-real-end\n")).toBe(true);
	expect(tail?.length).toBeLessThanOrEqual(2000);
});

test("an end whose notice could not be stored fails its step, so the retry sends it, and keeps the job's row", async () => {
	row = job({ status: "done", exitCode: 0, endedAt: STARTED });
	const deps = {
		boxes: memoryBoxes(),
		flags: { isFeatureEnabled: async () => true },
	} as Partial<TurnDeps> as TurnDeps;

	await expect(endJob(deps, AGENT, row.id)).rejects.toThrow(
		"the database is down",
	);
	expect(dropped).toBe(0);
});
