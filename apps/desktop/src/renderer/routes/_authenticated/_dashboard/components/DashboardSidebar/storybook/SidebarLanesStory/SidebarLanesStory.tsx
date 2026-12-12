import { cn } from "@superset/ui/utils";
import { type ComponentProps, useState } from "react";
import type {
	SidebarProjectGroup,
	SidebarProjectHostFilter,
	SidebarProjectSortMode,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import type {
	DashboardSidebarHiddenProject,
	DashboardSidebarPinnedWorkspace,
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
} from "../../types";
import {
	filterDashboardSidebarHiddenProjects,
	filterDashboardSidebarProjects,
} from "../../utils/filterDashboardSidebarProjects";
import { planProjectDrop } from "../../utils/planProjectDrop";
import { getProjectChildrenWorkspaces } from "../../utils/projectChildren";
import { SidebarStoryFrame } from "../SidebarStoryFrame";
import { SidebarLanesStoryContent } from "./components/SidebarLanesStoryContent";

type FrameProps = ComponentProps<typeof SidebarStoryFrame>;

interface SidebarLanesStoryProps {
	projects: DashboardSidebarProject[];
	projectGroups?: SidebarProjectGroup[];
	hiddenProjects?: DashboardSidebarHiddenProject[];
	pinnedWorkspaces?: DashboardSidebarPinnedWorkspace[];
	sessionChildren?: DashboardSidebarProjectChild[];
	activeWorkspaceId?: string | null;
	agentStatuses?: FrameProps["agentStatuses"];
	isCollapsed?: boolean;
	initialFilterQuery?: string;
	onSortModeChange: (mode: SidebarProjectSortMode) => void;
	onHostFilterChange: (filter: SidebarProjectHostFilter) => void;
	onShowHiddenProject: (projectId: string) => void;
}

/** Holds what the real container holds in state: the project order, sections and collapse, and the filter query. */
export function SidebarLanesStory({
	projects: initialProjects,
	projectGroups = [],
	hiddenProjects = [],
	pinnedWorkspaces = [],
	sessionChildren = [],
	activeWorkspaceId = null,
	agentStatuses,
	isCollapsed = false,
	initialFilterQuery = "",
	onSortModeChange,
	onHostFilterChange,
	onShowHiddenProject,
}: SidebarLanesStoryProps) {
	const [projects, setProjects] = useState(initialProjects);
	const [filterQuery, setFilterQuery] = useState(initialFilterQuery);
	const isFilterActive = filterQuery.trim() !== "";
	const displayedProjects = filterDashboardSidebarProjects(
		projects,
		filterQuery,
	);
	const displayedHiddenProjects = filterDashboardSidebarHiddenProjects(
		hiddenProjects,
		filterQuery,
	);

	return (
		<div
			className={cn(
				"flex h-[640px] flex-col overflow-y-auto border-r border-border bg-sidebar dark:bg-muted/35",
				isCollapsed ? "w-13 py-2" : "w-72",
			)}
			data-workspace-selection-surface
		>
			<SidebarStoryFrame
				projects={displayedProjects}
				pinnedWorkspaces={pinnedWorkspaces}
				sessionChildren={sessionChildren}
				projectGroups={projectGroups}
				activeWorkspaceId={activeWorkspaceId}
				agentStatuses={agentStatuses}
				isSidebarCollapsed={isCollapsed}
				isDragDisabled={isFilterActive}
				onReorderProjects={(reordered, moved) =>
					setProjects((current) => {
						const drop = planProjectDrop(
							current,
							reordered,
							moved,
							isCollapsed,
						);
						if (!drop) return current;
						return drop.order.flatMap((id) => {
							const project = current.find((item) => item.id === id);
							if (!project) return [];
							return project.id === drop.projectId
								? { ...project, groupId: drop.groupId }
								: project;
						});
					})
				}
			>
				<SidebarLanesStoryContent
					isCollapsed={isCollapsed}
					orderedGroups={projects}
					displayedGroups={displayedProjects}
					displayedHiddenProjects={displayedHiddenProjects}
					displayedPinnedWorkspaces={pinnedWorkspaces}
					displayedSessionWorkspaces={getProjectChildrenWorkspaces(
						sessionChildren,
					)}
					sessionChildren={sessionChildren}
					workspaceShortcutLabels={new Map()}
					sortMode="manual"
					hostFilter="all"
					isHostFilterShown
					projectFilterQuery={filterQuery}
					isFilterActive={isFilterActive}
					hasNoMatches={
						displayedProjects.length === 0 &&
						displayedHiddenProjects.length === 0
					}
					isProjectDragDisabled={isFilterActive}
					onSortModeChange={onSortModeChange}
					onHostFilterChange={onHostFilterChange}
					onProjectFilterQueryChange={setFilterQuery}
					onShowHiddenProject={onShowHiddenProject}
					onWorkspaceHover={() => {}}
					onToggleProjectCollapsed={(projectId) =>
						setProjects((current) =>
							current.map((project) =>
								project.id === projectId
									? { ...project, isCollapsed: !project.isCollapsed }
									: project,
							),
						)
					}
					onDeleteSection={() => {}}
					onRenameSection={() => {}}
					onToggleSectionCollapsed={() => {}}
				/>
			</SidebarStoryFrame>
		</div>
	);
}
