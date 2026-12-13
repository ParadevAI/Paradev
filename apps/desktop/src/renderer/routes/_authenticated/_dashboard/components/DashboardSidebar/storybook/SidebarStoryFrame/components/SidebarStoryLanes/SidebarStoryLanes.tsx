import type { ReactNode } from "react";
import { useSidebarLaneContents } from "../../../../hooks/useSidebarLaneContents";
import { useDashboardSidebarCustomLanes } from "../../../../providers/DashboardSidebarCustomLanesProvider";
import { DashboardSidebarDndProvider } from "../../../../providers/DashboardSidebarDndProvider";
import type {
	DashboardSidebarPinnedWorkspace,
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
} from "../../../../types";
import { getProjectChildrenWorkspaces } from "../../../../utils/projectChildren";

export type SidebarStoryLaneContents = ReturnType<
	typeof useSidebarLaneContents
>;

interface SidebarStoryLanesProps {
	projects: DashboardSidebarProject[];
	pinnedWorkspaces: DashboardSidebarPinnedWorkspace[];
	sessionChildren: DashboardSidebarProjectChild[];
	filterQuery: string;
	isSidebarCollapsed: boolean;
	isDragDisabled: boolean;
	onReorderProjects: (projectIds: string[]) => void;
	children: ReactNode | ((contents: SidebarStoryLaneContents) => ReactNode);
}

/** Splits the rows between the lanes with the hook the app uses, and hosts the drag context. */
export function SidebarStoryLanes({
	projects,
	pinnedWorkspaces,
	sessionChildren,
	filterQuery,
	isSidebarCollapsed,
	isDragDisabled,
	onReorderProjects,
	children,
}: SidebarStoryLanesProps) {
	const { placeItems } = useDashboardSidebarCustomLanes();
	const contents = useSidebarLaneContents({
		projects,
		sortedProjects: projects,
		hiddenProjects: [],
		pinnedWorkspaces,
		sessionWorkspaces: getProjectChildrenWorkspaces(sessionChildren),
		sessionChildren,
		hostFilter: "all",
		projectFilterQuery: filterQuery,
	});
	return (
		<DashboardSidebarDndProvider
			projects={contents.displayedProjects}
			pinnedWorkspaces={pinnedWorkspaces}
			sessionChildren={contents.unfiledSessionChildren}
			customLanes={contents.customLanes}
			isSidebarCollapsed={isSidebarCollapsed}
			workspaceShortcutLabels={new Map()}
			onReorderProjects={onReorderProjects}
			onPlaceItems={placeItems}
			isProjectDragDisabled={isDragDisabled}
			isChildDragDisabled={isDragDisabled}
		>
			{typeof children === "function" ? children(contents) : children}
		</DashboardSidebarDndProvider>
	);
}
