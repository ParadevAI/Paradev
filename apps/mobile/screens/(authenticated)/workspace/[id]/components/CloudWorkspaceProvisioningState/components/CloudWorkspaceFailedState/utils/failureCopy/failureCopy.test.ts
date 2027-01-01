import { expect, test } from "bun:test";
import type { CloudWorkspaceFailureReason } from "@superset/shared/cloud-workspace-status";
import { failureCopy } from "./failureCopy";

test("only a failure that a plan change can fix offers the plan", () => {
	expect(failureCopy("usage_limit").billing).toBe(true);
	expect(failureCopy("needs_paid_plan").billing).toBe(true);
	expect(failureCopy("create_failed").billing).toBe(false);
});

test("a row without a reason, or with one only a newer build knows, names none", () => {
	expect(failureCopy(null).reason).toBeNull();
	expect(
		failureCopy("region_down" as CloudWorkspaceFailureReason).reason,
	).toBeNull();
});
