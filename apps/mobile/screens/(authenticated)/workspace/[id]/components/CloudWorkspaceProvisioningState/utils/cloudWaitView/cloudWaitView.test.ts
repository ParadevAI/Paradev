import { expect, test } from "bun:test";
import { cloudWaitView } from "./cloudWaitView";

test("an awake or asleep workspace waits with a small indicator, not the start steps", () => {
	const view = (status: "provisioning" | "awake" | "asleep", stuck = false) =>
		cloudWaitView({ status, unreachable: true, stuck });
	expect(view("awake")).toBe("wait");
	expect(view("asleep")).toBe("wait");
	expect(view("asleep", true)).toBe("unreachable");
	expect(view("provisioning")).toBe("steps");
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
