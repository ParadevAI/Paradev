import { beforeEach, expect, spyOn, test } from "bun:test";
import { db } from "@superset/db/client";
import type { chatsJobs } from "@superset/db/schema";
import { stub } from "../../../../test/stub";
import { generateBoxKeys } from "./box-tokens";
import type { TurnDeps } from "./engine";
import { checkJob, jobNotice, runJobWatch } from "./job-watch";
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

test("a job's notice names it, says how it ended, and where its output is", () => {
	expect(jobNotice(job({ status: "exited", exitCode: 0 }))).toBe(
		'Your shell job "build_1", started 2026-12-16 09:30 UTC, exited with code 0.\nIts output: process/read with process id "build_1".',
	);
	expect(jobNotice(job({ status: "exited", exitCode: 0 }), "done\n")).toBe(
		'Your shell job "build_1", started 2026-12-16 09:30 UTC, exited with code 0.\nThe end of its output:\n<output>\ndone\n</output>',
	);
	expect(jobNotice(job({ status: "exited", exitCode: 0 }), "")).toContain(
		"It wrote no output.",
	);
	expect(jobNotice(job({ status: "lost" }))).toContain(
		"was lost: its box stopped or restarted before it ended",
	);
});
