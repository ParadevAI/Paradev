import { useArchiveWorkspaceIntent } from "renderer/stores/archive-workspace-intent";
import { useDashboardSidebarSelection } from "../../providers/DashboardSidebarSelectionProvider";
import type { DashboardSidebarWorkspace } from "../../types";

export function useBulkWorkspaceArchiveActions(
	selectedWorkspaces: readonly DashboardSidebarWorkspace[],
) {
	const { removeSelectedWorkspaces } = useDashboardSidebarSelection();

	const owned = selectedWorkspaces.filter((workspace) => workspace.isMine);
	const archiveSelection = () => {
		const ids = owned.map((workspace) => workspace.id);
		useArchiveWorkspaceIntent
			.getState()
			.request({ workspaceIds: ids, source: "bulk" });
		removeSelectedWorkspaces(ids);
	};

	return { archivableCount: owned.length, archiveSelection };
}
