import { afterEach, expect, test } from "bun:test";
import { cleanup, renderHook } from "@testing-library/react";
import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import { useNotificationStore } from "renderer/stores/notifications";
import { useMarkCloudWorkspaceSeen } from "./useMarkCloudWorkspaceSeen";

afterEach(() => {
	cleanup();
	useNotificationStore.setState({ workspaceSeenAt: {} });
});

test("opening a cloud workspace clears its finished dot", () => {
	const row = {
		id: "ws-1",
		status: "awake" as const,
		failureReason: null,
		agentStatus: "review" as const,
		agentStatusAt: new Date("2026-10-20T11:00:00Z"),
	};
	const agentStatus = () =>
		cloudRowDisplayState(row, {
			seenAt: useNotificationStore.getState().workspaceSeenAt[row.id],
		}).agentStatus;
	expect(agentStatus()).toBe("review");

	renderHook(() => useMarkCloudWorkspaceSeen(row));

	expect(agentStatus()).toBe("idle");
});
