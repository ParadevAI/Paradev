import { expect, test } from "bun:test";
import { cloudWaitView } from "./cloudWaitView";

test("a workspace being made waits like a waking one, with no start screen", () => {
	expect(
		cloudWaitView({ status: "provisioning", unreachable: false, stuck: false }),
	).toBe("wait");
});

test("a box that stays unreachable past the stuck time says so", () => {
	expect(
		cloudWaitView({ status: "asleep", unreachable: true, stuck: true }),
	).toBe("unreachable");
});

test("a failed wake says so at once, and a failed workspace still comes first", () => {
	const wake = { unreachable: false, stuck: false, wakeFailed: true };
	expect(cloudWaitView({ status: "asleep", ...wake })).toBe("unreachable");
	expect(cloudWaitView({ status: "failed", ...wake })).toBe("failed");
});

test("a failed workspace whose files are gone gets its own view before the generic failed one", () => {
	const failed = (failureReason: string | null) =>
		cloudWaitView({
			status: "failed",
			failureReason,
			unreachable: false,
			stuck: false,
		});
	expect(failed("snapshot_expired")).toBe("files-gone");
	expect(failed("sandbox_gone")).toBe("files-gone");
	expect(failed("create_failed")).toBe("failed");
	expect(failed(null)).toBe("failed");
});
