import type { SessionSnapshot } from "@superset/chat/core";
import { useEffect, useMemo, useRef } from "react";
import { useWorkspaceChangeset } from "../../../../hooks/useWorkspaceChangeset";
import { settledToolCalls } from "./utils/settledToolCalls";

const REFRESH_MS = 3_000;

export interface LiveChanges {
	files: number;
	additions: number;
	deletions: number;
}

/**
 * What the files-changed screen would list while a turn runs, read again as
 * the agent's tool calls finish. Null with no running turn or no change.
 */
export function useLiveChanges({
	workspaceId,
	turnId,
	items,
}: {
	workspaceId: string;
	turnId: string | null;
	items: SessionSnapshot["items"];
}): LiveChanges | null {
	const { files, additions, deletions, refetch } = useWorkspaceChangeset(
		turnId === null ? null : workspaceId,
	);
	const settled = useMemo(
		() => settledToolCalls(items, turnId),
		[items, turnId],
	);
	const lastRefreshAt = useRef(0);
	useEffect(() => {
		if (settled === 0) return;
		const wait = Math.max(0, lastRefreshAt.current + REFRESH_MS - Date.now());
		const timer = setTimeout(() => {
			lastRefreshAt.current = Date.now();
			void refetch();
		}, wait);
		return () => clearTimeout(timer);
	}, [settled, refetch]);

	if (turnId === null || files.length === 0) return null;
	return { files: files.length, additions, deletions };
}
