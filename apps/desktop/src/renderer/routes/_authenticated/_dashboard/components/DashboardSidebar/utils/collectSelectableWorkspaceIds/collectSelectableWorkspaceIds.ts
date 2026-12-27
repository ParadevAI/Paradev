import type { DashboardSidebarProjectChild } from "../../types";

interface SelectableLane {
	isCollapsed: boolean;
	children: readonly DashboardSidebarProjectChild[];
}

/**
 * Ids of the rows a bulk selection may hold: every row the sidebar shows
 * right now. A row hidden by a collapsed lane or a collapsed group must leave
 * the selection, or bulk actions (Delete included) would act on rows the
 * user cannot see.
 */
export function collectSelectableWorkspaceIds(
	lanes: readonly SelectableLane[],
): Set<string> {
	const ids = new Set<string>();
	for (const lane of lanes) {
		if (lane.isCollapsed) continue;
		for (const child of lane.children) {
			const workspaces =
				child.type === "workspace"
					? [child.workspace]
					: child.section.isCollapsed
						? []
						: child.section.workspaces;
			for (const workspace of workspaces) {
				if (workspace.pendingTransaction?.type !== "insert") {
					ids.add(workspace.id);
				}
			}
		}
	}
	return ids;
}
