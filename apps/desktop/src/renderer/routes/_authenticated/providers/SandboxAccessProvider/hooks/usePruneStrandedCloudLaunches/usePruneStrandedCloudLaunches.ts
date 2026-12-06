import type { WorkspaceState } from "@superset/panes";
import { useEffect } from "react";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import type { PaneViewerData } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/types";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { pendingCloudLaunchPane } from "renderer/stores/workspace-creates/pendingCloudLaunch";

/**
 * A create seeds its launch pane before the workspace exists; one the app
 * quit on, or that failed, never gets a row. Pruned against the list the server answered.
 */
export function usePruneStrandedCloudLaunches(
	workspaces: CloudWorkspaceRow[] | undefined,
	answered: boolean,
): void {
	const collections = useCollections();
	useEffect(() => {
		if (!workspaces || !answered) return;
		const listed = new Set(workspaces.map(({ id }) => id));
		for (const row of collections.workspaceLocalState.state.values()) {
			const layout = row.paneLayout as WorkspaceState<PaneViewerData>;
			if (!listed.has(row.workspaceId) && pendingCloudLaunchPane(layout)) {
				collections.workspaceLocalState.delete(row.workspaceId);
			}
		}
	}, [collections, workspaces, answered]);
}
