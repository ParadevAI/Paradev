import type {
	DashboardSidebarCustomLane,
	DashboardSidebarCustomLaneItem,
	DashboardSidebarProject,
	DashboardSidebarWorkspace,
} from "../../types";
import { parseItemKey, type SidebarCustomLane } from "../customLanes";

interface ResolveCustomLanesOptions {
	lanes: readonly SidebarCustomLane[];
	/** The projects the sidebar shows now. */
	projectsById: ReadonlyMap<string, DashboardSidebarProject>;
	/** Every workspace that is not pinned. */
	workspacesById: ReadonlyMap<string, DashboardSidebarWorkspace>;
	isWorkspaceShown: (workspace: DashboardSidebarWorkspace) => boolean;
}

/**
 * Gives each lane the rows it shows. A key with no row is skipped: the item
 * is pinned, hidden by a filter, or gone.
 */
export function resolveCustomLanes({
	lanes,
	projectsById,
	workspacesById,
	isWorkspaceShown,
}: ResolveCustomLanesOptions): DashboardSidebarCustomLane[] {
	return lanes.map((lane) => ({
		id: lane.id,
		name: lane.name,
		isCollapsed: lane.isCollapsed,
		items: lane.itemKeys.flatMap((key): DashboardSidebarCustomLaneItem[] => {
			const item = parseItemKey(key);
			if (item?.type === "project") {
				const project = projectsById.get(item.id);
				return project ? [{ type: "project", project }] : [];
			}
			if (item?.type === "workspace") {
				const workspace = workspacesById.get(item.id);
				return workspace && isWorkspaceShown(workspace)
					? [{ type: "workspace", workspace }]
					: [];
			}
			return [];
		}),
	}));
}
