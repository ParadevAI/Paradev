import { expect, test } from "bun:test";
import { holdFailure } from "./holdFailure";

const failed = { workspaceId: "a", failed: true };

test("a failed session list stays failed while it is asked again", () => {
	const asking = { workspaceId: "a", ready: false, failed: false };
	expect(holdFailure(failed, asking)).toBe(failed);
	expect(holdFailure({ ...failed, failed: false }, asking).failed).toBe(false);
});

test("an answer or another workspace ends the failure", () => {
	expect(
		holdFailure(failed, { workspaceId: "a", ready: true, failed: false }),
	).toEqual({ workspaceId: "a", failed: false });
	expect(
		holdFailure(failed, { workspaceId: "b", ready: false, failed: false }),
	).toEqual({ workspaceId: "b", failed: false });
});
