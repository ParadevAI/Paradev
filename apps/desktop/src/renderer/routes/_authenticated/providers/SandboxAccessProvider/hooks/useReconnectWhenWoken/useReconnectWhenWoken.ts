import { isAwakeCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { reconnectEventBusIfDown } from "@superset/workspace-client";
import { useEffect, useRef } from "react";

/** A box woken by another client or an agent: its socket closed when the box stopped. */
export function useReconnectWhenWoken(
	rows: readonly { id: string; status: string }[],
	targets: readonly { workspaceId: string; url: string }[],
): void {
	const statuses = useRef(new Map<string, string>());
	useEffect(() => {
		for (const target of targets) {
			const previous = statuses.current.get(target.workspaceId);
			const status = rows.find((row) => row.id === target.workspaceId)?.status;
			if (
				previous !== undefined &&
				!isAwakeCloudWorkspaceStatus(previous) &&
				isAwakeCloudWorkspaceStatus(status)
			) {
				reconnectEventBusIfDown(target.url);
			}
		}
		statuses.current = new Map(rows.map((row) => [row.id, row.status]));
	}, [rows, targets]);
}
