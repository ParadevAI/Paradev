import { describe, expect, test } from "bun:test";
import { isUnusedDelivery } from "./isUnusedDelivery";

describe("isUnusedDelivery", () => {
	test("skips workflow runs and check suites that have not completed", () => {
		expect(isUnusedDelivery("workflow_run", { action: "requested" })).toBe(
			true,
		);
		expect(isUnusedDelivery("workflow_run", { action: "in_progress" })).toBe(
			true,
		);
		expect(isUnusedDelivery("check_suite", { action: "requested" })).toBe(true);
	});

	test("keeps completed workflow runs and check suites for triggers", () => {
		expect(
			isUnusedDelivery("workflow_run", {
				action: "completed",
				workflow_run: { conclusion: "failure" },
			}),
		).toBe(false);
		expect(isUnusedDelivery("check_suite", { action: "completed" })).toBe(
			false,
		);
	});

	test("skips check runs only when they name no pull request", () => {
		expect(
			isUnusedDelivery("check_run", {
				action: "completed",
				check_run: { pull_requests: [] },
			}),
		).toBe(true);
		expect(
			isUnusedDelivery("check_run", {
				action: "completed",
				check_run: { pull_requests: [{ number: 7 }] },
			}),
		).toBe(false);
	});

	test("never skips other event types", () => {
		expect(isUnusedDelivery("pull_request", { action: "edited" })).toBe(false);
		expect(isUnusedDelivery("installation", { action: "deleted" })).toBe(false);
	});
});
