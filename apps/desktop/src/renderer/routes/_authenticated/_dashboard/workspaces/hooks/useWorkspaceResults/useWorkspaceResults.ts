import { useDeferredValue, useMemo } from "react";
import type { BoardColumnKey } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";

export function useWorkspaceResults<T>(
	workspaces: T[],
	isReady: boolean,
	isArchivedView: boolean,
	statusFilters: readonly BoardColumnKey[],
	projectFilters: readonly string[],
) {
	const snapshot = useMemo(
		() => ({
			workspaces,
			isReady,
			isArchivedView,
			statusFilters,
			projectFilters,
		}),
		[workspaces, isReady, isArchivedView, statusFilters, projectFilters],
	);
	// Defer live rows and readiness together to avoid a false empty state.
	// Across archive transitions, Delete must target the current filter selection.
	const liveResults = useDeferredValue(isArchivedView ? null : snapshot);
	return isArchivedView ? snapshot : (liveResults ?? snapshot);
}
