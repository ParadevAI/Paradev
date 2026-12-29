import { useDeferredValue, useMemo } from "react";

export function useWorkspaceResults<T>(
	workspaces: T[],
	isReady: boolean,
	isArchivedView: boolean,
) {
	const snapshot = useMemo(
		() => ({ workspaces, isReady, isArchivedView }),
		[workspaces, isReady, isArchivedView],
	);
	// Defer live rows and readiness together to avoid a false empty state.
	// Across archive transitions, Delete must target the current filter selection.
	const liveResults = useDeferredValue(isArchivedView ? null : snapshot);
	return isArchivedView ? snapshot : (liveResults ?? snapshot);
}
