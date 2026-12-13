import { describe, expect, test } from "bun:test";
import { type IncomingCheckRun, mergeCheckRun } from "./mergeCheckRun";

function run(overrides: Partial<IncomingCheckRun>): IncomingCheckRun {
	return {
		id: 1,
		name: "build",
		status: "completed",
		conclusion: "success",
		details_url: null,
		started_at: "2026-01-01T00:00:00Z",
		completed_at: "2026-01-01T00:05:00Z",
		...overrides,
	};
}

describe("mergeCheckRun", () => {
	test("keeps both checks when two runs land on the same PR in either order", () => {
		const failed = run({ id: 1, name: "lint", conclusion: "failure" });
		const passed = run({ id: 2, name: "test", conclusion: "success" });

		const ab = mergeCheckRun(mergeCheckRun([], failed).checks, passed);
		const ba = mergeCheckRun(mergeCheckRun([], passed).checks, failed);

		for (const result of [ab, ba]) {
			expect(result.checks.map((c) => c.name).sort()).toEqual(["lint", "test"]);
			expect(result.checksStatus).toBe("failure");
		}
	});

	test("a late created event does not roll a completed run back to pending", () => {
		const completed = mergeCheckRun(
			[],
			run({ id: 7, conclusion: "failure" }),
		).checks;

		const late = mergeCheckRun(
			completed,
			run({
				id: 7,
				status: "queued",
				conclusion: null,
				completed_at: null,
				started_at: "2026-01-01T00:00:00Z",
			}),
		);

		expect(late.changed).toBe(false);
		expect(late.checks[0]?.status).toBe("completed");
		expect(late.checksStatus).toBe("failure");
	});

	test("an older run does not replace a newer run of the same check", () => {
		const newer = mergeCheckRun(
			[],
			run({
				id: 9,
				started_at: "2026-01-01T01:00:00Z",
				completed_at: null,
				status: "in_progress",
				conclusion: null,
			}),
		).checks;

		const older = mergeCheckRun(newer, run({ id: 8, conclusion: "failure" }));

		expect(older.changed).toBe(false);
		expect(older.checks[0]?.checkRunId).toBe("9");
	});

	test("a re-run replaces the previous completed run", () => {
		const completed = mergeCheckRun(
			[],
			run({ id: 1, conclusion: "failure" }),
		).checks;

		const rerun = mergeCheckRun(
			completed,
			run({
				id: 2,
				status: "queued",
				conclusion: null,
				started_at: "2026-01-01T00:10:00Z",
				completed_at: null,
			}),
		);

		expect(rerun.checks).toHaveLength(1);
		expect(rerun.checksStatus).toBe("pending");
	});

	test("an entry written without a timestamp is treated as older", () => {
		const legacy = [{ name: "build", status: "in_progress", conclusion: null }];

		const result = mergeCheckRun(legacy, run({ id: 3 }));

		expect(result.checksStatus).toBe("success");
	});
});
