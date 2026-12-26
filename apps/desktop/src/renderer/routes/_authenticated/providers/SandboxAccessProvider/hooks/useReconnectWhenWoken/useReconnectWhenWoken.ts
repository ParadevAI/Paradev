import { reconnectEventBusIfDown } from "@superset/workspace-client";
import { useEffect, useRef } from "react";
import { wokenTargetUrls } from "./utils/wokenTargetUrls";

/** A box woken by another client or an agent: its socket closed when the box stopped. */
export function useReconnectWhenWoken(
	rows: readonly { id: string; status: string }[],
	targets: readonly { workspaceId: string; url: string }[],
): void {
	const statuses = useRef(new Map<string, string>());
	useEffect(() => {
		for (const url of wokenTargetUrls(statuses.current, rows, targets)) {
			reconnectEventBusIfDown(url);
		}
		statuses.current = new Map(rows.map((row) => [row.id, row.status]));
	}, [rows, targets]);
}
