import { describe, expect, test } from "bun:test";
import { filesGone, notStartedFor } from "./filesGone";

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

	test("the not-started banner is hidden while the files-gone one shows", () => {
		const notStarted = { workspaceId: "ws_1" };
		const gone = {
			status: "failed",
			failureReason: "snapshot_expired",
		} as const;
		const asleep = { status: "asleep", failureReason: null } as const;
		expect(notStartedFor("ws_1", notStarted, gone)).toBeNull();
		expect(notStartedFor("ws_1", notStarted, asleep)).toBe(notStarted);
		expect(notStartedFor("ws_2", notStarted, asleep)).toBeNull();
	});
});
