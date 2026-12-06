import type { WorkspaceState } from "@superset/panes";
import { eq } from "@tanstack/db";
import { useLiveQuery } from "@tanstack/react-db";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { holdsCloudLaunch } from "renderer/stores/workspace-creates/pendingCloudLaunch";
import type { PaneViewerData } from "../../types";

export function useHoldsCloudLaunch(workspaceId: string): boolean {
	const collections = useCollections();
	const { data: rows = [], isReady } = useLiveQuery(
		(query) =>
			query
				.from({ local: collections.workspaceLocalState })
				.where(({ local }) => eq(local.workspaceId, workspaceId)),
		[collections, workspaceId],
	);
	const row = isReady
		? rows.find((candidate) => candidate.workspaceId === workspaceId)
		: collections.workspaceLocalState.get(workspaceId);
	return holdsCloudLaunch(
		row?.paneLayout as WorkspaceState<PaneViewerData> | undefined,
	);
}
