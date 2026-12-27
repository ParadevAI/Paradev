import { expect, test } from "bun:test";
import { runBranchName } from "./runBranchName";

test("two runs of one automation in the same second get different branches", () => {
	const now = new Date("2026-12-10T00:31:07.120Z");
	const name = "Investigate flaky checkout test, with a long name";

	const first = runBranchName(
		name,
		"645f995a-3ecf-46d1-bb34-14d74bbc4167",
		now,
	);
	const second = runBranchName(
		name,
		"1ce1a080-f2e8-42fd-9af1-d29e6fc896c6",
		now,
	);

	expect(second).not.toBe(first);
	expect(first).toBe(
		"investigate-flaky-checkout-tes-2026-12-10-00-31-07-645f995a",
	);
});
