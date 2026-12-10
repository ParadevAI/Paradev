import { describe, expect, test } from "bun:test";
import { filesGone } from "./filesGone";

describe("filesGone", () => {
	test("only a failed row whose saved state or machine is gone", () => {
		expect(
			filesGone({ status: "failed", failureReason: "snapshot_expired" }),
		).toBe(true);
		expect(filesGone({ status: "failed", failureReason: "sandbox_gone" })).toBe(
			true,
		);
		expect(
			filesGone({ status: "failed", failureReason: "create_failed" }),
		).toBe(false);
		expect(filesGone({ status: "asleep", failureReason: null })).toBe(false);
	});
});
