import { expect, test } from "bun:test";
import { notStartedFor } from "./notStartedFor";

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
