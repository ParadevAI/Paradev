import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Trans, useLingui } from "@lingui/react/macro";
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
	DashboardSidebarWorkspace,
} from "../../types";
import { DashboardSidebarBulkActions } from "../DashboardSidebarBulkActions";
import { DashboardSidebarHiddenProjects } from "../DashboardSidebarHiddenProjects";
import { DashboardSidebarLaneBody } from "../DashboardSidebarLaneBody";
import { DashboardSidebarLaneList } from "../DashboardSidebarLaneList";
import { DashboardSidebarProjectGroupHeader } from "../DashboardSidebarProjectGroupHeader";
import { DashboardSidebarSessionsSection } from "../DashboardSidebarSessionsSection";
import { DashboardSidebarUngroupedDropTarget } from "../DashboardSidebarUngroupedDropTarget";
import { DashboardSidebarWorkspacesHeader } from "../DashboardSidebarWorkspacesHeader";
import { SortableProjectWrapper } from "../SortableProjectWrapper";

interface DashboardSidebarLanesViewProps {
	isCollapsed: boolean;
	/** Every project in manual order, before the sort and the filters. */
	orderedGroups: DashboardSidebarProject[];
	/** The projects on screen: sorted and filtered. */
	displayedGroups: DashboardSidebarProject[];
	projectGroups: SidebarProjectGroup[];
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

/** The Pinned, Projects and Sessions lanes, from data the caller supplies. */
export function DashboardSidebarLanesView({
	isCollapsed,
	orderedGroups,
	displayedGroups,
	projectGroups,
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
	const ungroupedProjects = displayedGroups.filter(
		(project) => project.groupId === null,
	);
	// One sortable list per section: rows of one list never shift across the
	// header of another, and a drop still resolves against every project.
	const renderProjectList = (projects: DashboardSidebarProject[]) => (
		<SortableContext
			items={projects.map((project) => project.id)}
			strategy={verticalListSortingStrategy}
		>
			{projects.map((project) => (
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
	);
	const emptyProjectList = (
		<div className="px-4 py-1 text-xs text-muted-foreground/70">
			<Trans>No projects</Trans>
		</div>
	);

	const projectsLane = (
		<>
			{!isCollapsed && (
				<DashboardSidebarLaneBody isCollapsed={false}>
					{projectGroups.map((group) => {
						const projects = displayedGroups.filter(
							(project) => project.groupId === group.id,
						);
						if (isFilterActive && projects.length === 0) return null;
						return (
							<div key={group.id} className="mb-3">
								<DashboardSidebarProjectGroupHeader group={group} />
								<DashboardSidebarLaneBody isCollapsed={group.isCollapsed}>
									{renderProjectList(projects)}
									{projects.length === 0 && emptyProjectList}
								</DashboardSidebarLaneBody>
							</div>
						);
					})}
				</DashboardSidebarLaneBody>
			)}
			{!isCollapsed && (
				<DashboardSidebarBulkActions
					projects={orderedGroups}
					sessionChildren={sessionChildren}
				>
					<DashboardSidebarUngroupedDropTarget
						disabled={projectGroups.length === 0}
					>
						<DashboardSidebarWorkspacesHeader
							sortMode={sortMode}
							onSortModeChange={onSortModeChange}
							hostFilter={isHostFilterShown ? hostFilter : null}
							onHostFilterChange={onHostFilterChange}
							filterQuery={projectFilterQuery}
							onFilterQueryChange={onProjectFilterQueryChange}
						/>
					</DashboardSidebarUngroupedDropTarget>
				</DashboardSidebarBulkActions>
			)}
			<DashboardSidebarLaneBody
				isCollapsed={!isCollapsed && workspacesListCollapsed}
			>
				{renderProjectList(isCollapsed ? displayedGroups : ungroupedProjects)}
				{!isCollapsed &&
					!isFilterActive &&
					projectGroups.length > 0 &&
					ungroupedProjects.length === 0 &&
					emptyProjectList}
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
		<DashboardSidebarLaneList
			isCollapsed={isCollapsed}
			isDragDisabled={isFilterActive}
			pinnedWorkspaces={displayedPinnedWorkspaces}
			hasProjects={displayedGroups.length > 0}
			hasSessions={displayedSessionWorkspaces.length > 0}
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
	);
}
