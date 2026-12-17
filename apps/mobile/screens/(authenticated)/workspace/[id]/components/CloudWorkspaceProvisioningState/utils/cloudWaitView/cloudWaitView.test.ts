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
