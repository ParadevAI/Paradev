import type {
	DashboardSidebarCustomLane,
	DashboardSidebarProject,
	DashboardSidebarWorkspace,
} from "../../types";
import { getProjectChildrenWorkspaces } from "../projectChildren";

interface OrderShortcutWorkspacesInput {
	/** In the order the sidebar shows them. */
	customLanes: readonly DashboardSidebarCustomLane[];
	/** The projects in no custom lane. */
	unfiledProjects: readonly DashboardSidebarProject[];
	/** The sessions in no custom lane. */
	unfiledSessions: readonly DashboardSidebarWorkspace[];
}

/**
 * The workspaces in the order the jump shortcuts count them: the rows of
 * each custom lane, then the Projects lane, then the Sessions lane.
 */
export function orderShortcutWorkspaces({
	customLanes,
	unfiledProjects,
	unfiledSessions,
}: OrderShortcutWorkspacesInput): DashboardSidebarWorkspace[] {
	return [
		...customLanes.flatMap((lane) =>
			lane.items.flatMap((item) =>
				item.type === "project"
					? getProjectChildrenWorkspaces(item.project.children)
					: [item.workspace],
			),
		),
		...unfiledProjects.flatMap((project) =>
			getProjectChildrenWorkspaces(project.children),
		),
		...unfiledSessions,
	];
}
