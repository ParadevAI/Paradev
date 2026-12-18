import { beforeEach, expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@superset/db/client";
import type { chatsJobs } from "@superset/db/schema";
import { createExecServer, execServerHandler } from "@superset/exec-server";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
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
const STARTED = new Date("2026-12-16T09:30:00Z");
const job = (fields: Partial<JobRow> = {}): JobRow => ({
	id: "build_1",
	agentId: AGENT,
	groupId: crypto.randomUUID(),
	turnId: null,
	kind: "shell",
	status: "running",
	exitCode: null,
	notifyPattern: null,
	startedAt: STARTED,
	endedAt: null,
	claimedAt: null,
	runId: null,
	sessionId: "s1",
	description: "the build",
	agentType: null,
	background: true,
	waitingTurnId: null,
	result: null,
	steps: null,
	lifeMs: 30 * 60_000,
	stopReason: null,
	notices: 0,
	noticesSince: null,
	...fields,
});

let row: JobRow;
const closed: Partial<JobRow>[] = [];

stub(db, {
	select: () => ({ from: () => ({ where: async () => [row] }) }),
	update: () => ({
		set: (fields: Partial<JobRow>) => ({
			where: async () => {
				closed.push(fields);
			},
		}),
	}),
});

beforeEach(() => {
	row = job();
	closed.length = 0;
});

const keys = generateBoxKeys();
const depsWith = (
	boxes: TurnDeps["boxes"],
	execFetch?: TurnDeps["execFetch"],
) =>
	({
		boxes,
		boxKeys: () => keys,
		execFetch,
	}) as Partial<TurnDeps> as TurnDeps;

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

	expect(await checkJob(depsWith(boxes), AGENT, row.id)).toBe("ended");

	expect(wake).not.toHaveBeenCalled();
	expect(closed).toMatchObject([{ status: "lost", exitCode: null }]);
});

test("a job the box lists as done is closed with its exit code", async () => {
	const boxes = memoryBoxes();
	await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
	const asked: string[] = [];
	const execFetch = async (url: string) => {
		asked.push(url);
		return Response.json({
			processes: [
				{
					processId: row.id,
					sessionId: "chat",
					status: "failed",
					startedAt: STARTED.toISOString(),
					endedAt: STARTED.toISOString(),
					exitCode: 3,
				},
			],
		});
	};

	expect(await checkJob(depsWith(boxes, execFetch), AGENT, row.id)).toBe(
		"ended",
	);

	expect(asked).toEqual(["/exec/v1/process/list"]);
	expect(closed).toMatchObject([{ status: "exited", exitCode: 3 }]);
});

test("a job's notice is a task notification: how it ended, its output file and last lines", () => {
	const done = jobNotice(job({ status: "exited", exitCode: 0 }), "a\nb\n");
	expect(done).toContain(
		"<task-id>build_1</task-id>\n<task-type>shell</task-type>",
	);
	expect(done).toContain(
		'<summary>Command "the build" exited with code 0</summary>\n<output-file>/agent/.exec/jobs/s1/build_1.log</output-file>\n<result>a\nb</result>',
	);
	expect(
		jobNotice(job({ status: "exited", exitCode: null, stopReason: "limit" })),
	).toContain('Command "the build" was stopped after its 30 min limit');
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
	await expect(endJob(deps, AGENT, "build_1")).resolves.toBeUndefined();
});

test("a job's notice shows the real end of a large output", async () => {
	const dir = mkdtempSync(join(tmpdir(), "job-tail-"));
	const server = createExecServer({ root: join(dir, "jobs"), cwd: dir });
	try {
		const handle = execServerHandler(server, () => true);
		const execFetch = (url: string, init: RequestInit) =>
			handle(new Request(`http://box${url}`, init));
		const boxes = memoryBoxes();
		await boxes.wake(AGENT, { boxId: "box_1", credential: "", env: {} });
		await server.call("process/start", {
			processId: "big_1",
			callId: "c1",
			sessionId: "s1",
			command:
				"head -c 3000000 /dev/zero | tr '\\0' a; echo; echo the-real-end",
		});
		for (let fromOffset = 0; ; ) {
			const out = await server.call("process/read", {
				sessionId: "s1",
				processId: "big_1",
				fromOffset,
				waitMs: 2_000,
			});
			if (out.status !== "running") break;
			fromOffset = out.nextOffset;
		}

		const tail = await jobOutputTail(
			depsWith(boxes, execFetch),
			AGENT,
			"big_1",
		);

		expect(tail?.endsWith("a\nthe-real-end\n")).toBe(true);
		expect(tail?.length).toBeLessThanOrEqual(2000);
	} finally {
		server.stopAll();
		rmSync(dir, { recursive: true, force: true });
	}
});
