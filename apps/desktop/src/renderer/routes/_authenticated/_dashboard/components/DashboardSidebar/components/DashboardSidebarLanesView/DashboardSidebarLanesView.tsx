import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Trans, useLingui } from "@lingui/react/macro";
import type {
	SidebarProjectHostFilter,
	SidebarProjectSortMode,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import type {
	DashboardSidebarCustomLane as CustomLane,
	DashboardSidebarHiddenProject,
	DashboardSidebarPinnedWorkspace,
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
	DashboardSidebarWorkspace,
} from "../../types";
import { DashboardSidebarBulkActions } from "../DashboardSidebarBulkActions";
import { DashboardSidebarCustomLane } from "../DashboardSidebarCustomLane";
import { DashboardSidebarHiddenProjects } from "../DashboardSidebarHiddenProjects";
import { DashboardSidebarLaneBody } from "../DashboardSidebarLaneBody";
import { DashboardSidebarLaneList } from "../DashboardSidebarLaneList";
import { DashboardSidebarSessionsSection } from "../DashboardSidebarSessionsSection";
import { DashboardSidebarWorkspacesHeader } from "../DashboardSidebarWorkspacesHeader";
import { SortableProjectWrapper } from "../SortableProjectWrapper";

interface DashboardSidebarLanesViewProps {
	isCollapsed: boolean;
	/** Every project, for the actions of a multi-row selection. */
	projects: DashboardSidebarProject[];
	/** The projects of the Projects lane: those in no custom lane. */
	unfiledProjects: DashboardSidebarProject[];
	customLanes: CustomLane[];
	displayedHiddenProjects: DashboardSidebarHiddenProject[];
	displayedPinnedWorkspaces: DashboardSidebarPinnedWorkspace[];
	displayedSessionWorkspaces: DashboardSidebarWorkspace[];
	sessionChildren: DashboardSidebarProjectChild[];
	workspacesListCollapsed: boolean;
	workspaceShortcutLabels: Map<string, string>;
	sortMode: SidebarProjectSortMode;
	hostFilter: SidebarProjectHostFilter;
	isHostFilterShown: boolean;
	projectFilterQuery: string;
	isFilterActive: boolean;
	hasNoMatches: boolean;
	isProjectDragDisabled: boolean;
	onSortModeChange: (mode: SidebarProjectSortMode) => void;
	onHostFilterChange: (filter: SidebarProjectHostFilter) => void;
	onProjectFilterQueryChange: (query: string) => void;
	onShowHiddenProject: (projectId: string) => void;
	onWorkspaceHover: (workspaceId: string) => void | Promise<void>;
	onToggleProjectCollapsed: (projectId: string) => void;
	onDeleteSection: (sectionId: string) => void;
	onRenameSection: (sectionId: string, name: string) => void;
	onToggleSectionCollapsed: (sectionId: string) => void;
}

export function DashboardSidebarLanesView({
	isCollapsed,
	projects,
	unfiledProjects,
	customLanes,
	displayedHiddenProjects,
	displayedPinnedWorkspaces,
	displayedSessionWorkspaces,
	sessionChildren,
	workspacesListCollapsed,
	workspaceShortcutLabels,
	sortMode,
	hostFilter,
	isHostFilterShown,
	projectFilterQuery,
	isFilterActive,
	hasNoMatches,
	isProjectDragDisabled,
	onSortModeChange,
	onHostFilterChange,
	onProjectFilterQueryChange,
	onShowHiddenProject,
	onWorkspaceHover,
	onToggleProjectCollapsed,
	onDeleteSection,
	onRenameSection,
	onToggleSectionCollapsed,
}: DashboardSidebarLanesViewProps) {
	const { t } = useLingui();
	const trimmedFilterQuery = projectFilterQuery.trim();
	const renderCustomLane = (lane: CustomLane) => (
		<DashboardSidebarCustomLane
			lane={lane}
			isSidebarCollapsed={isCollapsed}
			isProjectDragDisabled={isProjectDragDisabled}
			workspaceShortcutLabels={workspaceShortcutLabels}
			onWorkspaceHover={onWorkspaceHover}
			onToggleProjectCollapse={onToggleProjectCollapsed}
		/>
	);

	const projectsLane = (
		<>
			{!isCollapsed && (
				<DashboardSidebarWorkspacesHeader
					sortMode={sortMode}
					onSortModeChange={onSortModeChange}
					hostFilter={isHostFilterShown ? hostFilter : null}
					onHostFilterChange={onHostFilterChange}
					filterQuery={projectFilterQuery}
					onFilterQueryChange={onProjectFilterQueryChange}
				/>
			)}
			<DashboardSidebarLaneBody
				isCollapsed={!isCollapsed && workspacesListCollapsed}
			>
				<SortableContext
					items={unfiledProjects.map((project) => project.id)}
					strategy={verticalListSortingStrategy}
				>
					{unfiledProjects.map((project) => (
						<SortableProjectWrapper
							key={project.id}
							project={project}
							isCollapsed={isCollapsed}
							isDragDisabled={isProjectDragDisabled}
							workspaceShortcutLabels={workspaceShortcutLabels}
							onWorkspaceHover={onWorkspaceHover}
							onToggleCollapse={onToggleProjectCollapsed}
						/>
					))}
				</SortableContext>
				{!isCollapsed &&
					!isFilterActive &&
					customLanes.length > 0 &&
					unfiledProjects.length === 0 && (
						<div className="px-4 py-1 text-xs text-muted-foreground/70">
							<Trans>No projects</Trans>
						</div>
					)}
				{!isCollapsed && (
					<DashboardSidebarHiddenProjects
						projects={displayedHiddenProjects}
						onShow={onShowHiddenProject}
					/>
				)}
			</DashboardSidebarLaneBody>
			{!isCollapsed && isFilterActive && hasNoMatches && (
				<div className="select-text cursor-text px-4 py-2 text-xs text-muted-foreground">
					{trimmedFilterQuery !== ""
						? t({
								message: `No projects match "${trimmedFilterQuery}"`,
							})
						: hostFilter === "cloud"
							? t({ message: "No cloud workspaces" })
							: t({ message: "No local workspaces" })}
				</div>
			)}
		</>
	);

	return (
		<>
			{!isCollapsed && (
				<DashboardSidebarBulkActions
					projects={projects}
					sessionChildren={sessionChildren}
				/>
			)}
			<DashboardSidebarLaneList
				isCollapsed={isCollapsed}
				isDragDisabled={isFilterActive}
				pinnedWorkspaces={displayedPinnedWorkspaces}
				hasProjects={unfiledProjects.length > 0}
				hasSessions={displayedSessionWorkspaces.length > 0}
				customLanes={customLanes}
				renderCustomLane={renderCustomLane}
				projectsLane={projectsLane}
				sessionsLane={
					<DashboardSidebarSessionsSection
						sessionWorkspaces={displayedSessionWorkspaces}
						isCollapsed={isCollapsed}
						workspaceShortcutLabels={workspaceShortcutLabels}
						onWorkspaceHover={onWorkspaceHover}
						onDeleteSection={onDeleteSection}
						onRenameSection={onRenameSection}
						onToggleSectionCollapse={onToggleSectionCollapsed}
					/>
				}
				onWorkspaceHover={onWorkspaceHover}
			/>
		</>
	);
}
