import { expect, test } from "bun:test";
import { isFilesGoneCloudWorkspace } from "./cloud-workspace-status";

test("only a failed row whose saved box or snapshot is gone has its files gone", () => {
	expect(
		isFilesGoneCloudWorkspace({
			status: "failed",
			failureReason: "snapshot_expired",
		}),
	).toBe(true);
	expect(
		isFilesGoneCloudWorkspace({
			status: "failed",
			failureReason: "sandbox_gone",
		}),
	).toBe(true);
	expect(
		isFilesGoneCloudWorkspace({
			status: "failed",
			failureReason: "create_failed",
		}),
	).toBe(false);
	expect(
		isFilesGoneCloudWorkspace({
			status: "asleep",
			failureReason: "sandbox_gone",
		}),
	).toBe(false);
});
