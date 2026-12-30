import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import {
	getWorkspaceChangesetQueryKey,
	useWorkspaceChangeset,
} from "../../../../hooks/useWorkspaceChangeset";
import { useThrottledRefresh } from "./hooks/useThrottledRefresh";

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
	running,
	settledTools,
}: {
	workspaceId: string;
	running: boolean;
	/** How many of the turn's tool calls have finished: more means the files can have changed. */
	settledTools: number;
}): LiveChanges | null {
	const { files, additions, deletions, refetch } = useWorkspaceChangeset(
		running ? workspaceId : null,
	);
	useThrottledRefresh(running ? settledTools : 0, refetch, REFRESH_MS);

	const queryClient = useQueryClient();
	useEffect(() => {
		if (!running) return;
		return () => {
			void queryClient.invalidateQueries({
				queryKey: getWorkspaceChangesetQueryKey(workspaceId),
			});
		};
	}, [running, workspaceId, queryClient]);

	if (!running || files.length === 0) return null;
	return { files: files.length, additions, deletions };
}
