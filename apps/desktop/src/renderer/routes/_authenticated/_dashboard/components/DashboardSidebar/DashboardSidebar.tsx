import {
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Trans, useLingui } from "@lingui/react/macro";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { OverflowFadeContainer } from "@superset/ui/overflow-fade-container";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { useNavigate } from "@tanstack/react-router";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HiOutlineCog6Tooth } from "react-icons/hi2";
import {
	SidebarCardSlot,
	useHiringCard,
	usePaymentFailedCard,
	useReleaseNotesCard,
} from "renderer/components/SidebarCardSlot";
import { UpdatesPill } from "renderer/components/UpdatesPill";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { useMatchRoute } from "renderer/hooks/useMatchRoute";
import { useParadevShell } from "renderer/hooks/useParadevShell";
import { useUserPreferences } from "renderer/hooks/useUserPreferences";
import { useHotkeyDisplay } from "renderer/hotkeys";
import { ChatsSidebar } from "renderer/routes/_authenticated/_dashboard/chats/components/ChatsSidebar";
import { ParadevAnywhereButton } from "renderer/routes/_authenticated/_dashboard/components/ParadevAnywhereButton";
import { OrganizationDropdown } from "renderer/routes/_authenticated/_dashboard/components/TopBar/components/OrganizationDropdown";
import { useIsChatSection } from "renderer/routes/_authenticated/_dashboard/hooks/useIsChatSection";
import { useDashboardSidebarState } from "renderer/routes/_authenticated/hooks/useDashboardSidebarState";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useNotificationStore } from "renderer/stores/notifications";
import { useReleaseNotesCardStore } from "renderer/stores/release-notes-card";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import { DashboardSidebarBulkActions } from "./components/DashboardSidebarBulkActions";
import { DashboardSidebarBulkDeleteMount } from "./components/DashboardSidebarBulkDeleteMount";
import { DashboardSidebarGithubNotice } from "./components/DashboardSidebarGithubNotice";
import { DashboardSidebarHeader } from "./components/DashboardSidebarHeader";
import { DashboardSidebarHiddenProjects } from "./components/DashboardSidebarHiddenProjects";
import { DashboardSidebarHoverCardOverlay } from "./components/DashboardSidebarHoverCardOverlay";
import { DashboardSidebarLaneBody } from "./components/DashboardSidebarLaneBody";
import { DashboardSidebarLaneList } from "./components/DashboardSidebarLaneList";
import { DashboardSidebarProjectGroupHeader } from "./components/DashboardSidebarProjectGroupHeader";
import { DashboardSidebarProjectSection } from "./components/DashboardSidebarProjectSection";
import { DashboardSidebarSectionRenameProvider } from "./components/DashboardSidebarSectionRenameContext";
import { DashboardSidebarSessionsSection } from "./components/DashboardSidebarSessionsSection";
import { DashboardSidebarShellHeader } from "./components/DashboardSidebarShellHeader";
import { DashboardSidebarUngroupedDropTarget } from "./components/DashboardSidebarUngroupedDropTarget";
import { DashboardSidebarWorkspacesHeader } from "./components/DashboardSidebarWorkspacesHeader";
import { useGettingStartedCard } from "./components/GettingStartedCard";
import { useSetupScriptCard } from "./components/SetupScriptCard";
import {
	getBlockedDragProps,
	useBlockedDragNotice,
} from "./hooks/useBlockedDragNotice";
import { useDashboardSidebarData } from "./hooks/useDashboardSidebarData";
import { useDashboardSidebarShortcuts } from "./hooks/useDashboardSidebarShortcuts";
import { useMigrateLegacySidebarFolders } from "./hooks/useMigrateLegacySidebarFolders";
import { useDashboardSidebarDnd } from "./hooks/useSidebarDnd";
import { DashboardSidebarActionsProvider } from "./providers/DashboardSidebarActionsProvider";
import { DashboardSidebarDndProvider } from "./providers/DashboardSidebarDndProvider";
import { DashboardSidebarHoverProvider } from "./providers/DashboardSidebarHoverProvider";
import {
	DashboardSidebarProjectGroupsProvider,
	useDashboardSidebarProjectGroups,
} from "./providers/DashboardSidebarProjectGroupsProvider";
import { DashboardSidebarSelectionProvider } from "./providers/DashboardSidebarSelectionProvider";
import {
	DashboardSidebarWorkspaceStatusProvider,
	type SidebarStatusWorkspaceRef,
} from "./providers/DashboardSidebarWorkspaceStatusProvider";
import type { DashboardSidebarProject } from "./types";
import { collectSelectableWorkspaceIds } from "./utils/collectSelectableWorkspaceIds";
import {
	filterDashboardSidebarHiddenProjects,
	filterDashboardSidebarProjects,
} from "./utils/filterDashboardSidebarProjects";
import {
	filterDashboardSidebarProjectsByHost,
	matchesHostFilter,
} from "./utils/filterDashboardSidebarProjectsByHost";
import { orderProjectsByGroup } from "./utils/orderProjectsByGroup";
import { getProjectChildrenWorkspaces } from "./utils/projectChildren";
import { sortDashboardSidebarProjects } from "./utils/sortDashboardSidebarProjects";

interface DashboardSidebarProps {
	isCollapsed?: boolean;
}

interface SortableProjectWrapperProps {
	project: DashboardSidebarProject;
	isCollapsed: boolean;
	isDragDisabled: boolean;
	workspaceShortcutLabels: Map<string, string>;
	onWorkspaceHover: (workspaceId: string) => void | Promise<void>;
	onToggleCollapse: (projectId: string) => void;
}

const SortableProjectWrapper = memo(function SortableProjectWrapper({
	project,
	isCollapsed,
	isDragDisabled,
	workspaceShortcutLabels,
	onWorkspaceHover,
	onToggleCollapse,
}: SortableProjectWrapperProps) {
	const { activeType } = useDashboardSidebarDnd();
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: project.id, disabled: isDragDisabled });
	const isDraggingProject = activeType === "project";

	// useSortable re-renders this wrapper on every pointer move of any drag in
	// the sidebar's DndContext; the project section subtree is expensive, so
	// keep it referentially stable while only the wrapper transform changes.
	const section = useMemo(
		() => (
			<DashboardSidebarProjectSection
				project={project}
				isSidebarCollapsed={isCollapsed}
				isDraggingProject={isDraggingProject}
				workspaceShortcutLabels={workspaceShortcutLabels}
				onWorkspaceHover={onWorkspaceHover}
				onToggleCollapse={onToggleCollapse}
				dragHandleListeners={listeners}
				dragHandleAttributes={attributes}
			/>
		),
		[
			project,
			isCollapsed,
			isDraggingProject,
			workspaceShortcutLabels,
			onWorkspaceHover,
			onToggleCollapse,
			listeners,
			attributes,
		],
	);

	return (
		<div
			ref={setNodeRef}
			style={{
				transform: CSS.Translate.toString(transform),
				transition,
				opacity: isDragging ? 0.5 : undefined,
			}}
			{...getBlockedDragProps(isDragDisabled)}
		>
			{section}
		</div>
	);
});

const DashboardSidebarContent = memo(function DashboardSidebarContent({
	isCollapsed = false,
}: DashboardSidebarProps) {
	const { t } = useLingui();
	const isCloudEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES) === true;
	const isChannelsEnabled =
		useFeatureFlagEnabled(FEATURE_FLAGS.CHANNELS) === true;
	const {
		groups,
		hiddenProjects,
		pinnedWorkspaces,
		sessionWorkspaces,
		sessionChildren,
		githubStatus,
		refreshWorkspacePullRequest,
		toggleProjectCollapsed,
	} = useDashboardSidebarData();
	const {
		deleteSection,
		reorderProjects,
		renameSection,
		setProjectHidden,
		toggleSectionCollapsed,
	} = useDashboardSidebarState();
	const { groups: projectGroups, setProjectGroup } =
		useDashboardSidebarProjectGroups();
	const showHiddenProject = useCallback(
		(projectId: string) => setProjectHidden(projectId, false),
		[setProjectHidden],
	);
	// Converts legacy uuid-keyed folders to tag-backed folders in the
	// background; retries whenever the workspace cache changes.
	useMigrateLegacySidebarFolders();
	const navigate = useNavigate();
	const matchRoute = useMatchRoute();
	const settingsHotkey = useHotkeyDisplay("OPEN_SETTINGS").text;
	const isSettingsOpen = !!matchRoute({ to: "/settings", fuzzy: true });
	const footerRef = useRef<HTMLDivElement>(null);
	const { activeHostUrl } = useLocalHostService();
	const workspaceRouteMatch = matchRoute({ to: "/workspace/$workspaceId" });
	const activeWorkspaceId = workspaceRouteMatch
		? workspaceRouteMatch.workspaceId
		: null;
	const isParadevShell = useParadevShell();
	const isChatSection = useIsChatSection();
	const workspacesListCollapsed = useSidebarSectionsCollapseStore(
		(s) => s.collapsed.workspaces,
	);
	const {
		preferences,
		setSidebarProjectSortMode,
		setSidebarProjectHostFilter,
	} = useUserPreferences();
	const sortMode = preferences.sidebarProjectSortMode;
	// The icon rail has no control for the filter, so it rests there.
	const hostFilter =
		isCloudEnabled && !isCollapsed
			? preferences.sidebarProjectHostFilter
			: "all";
	const [projectFilterQuery, setProjectFilterQuery] = useState("");
	// The icon rail hides the Projects header (and its filter input); a
	// filter left active there would invisibly hide projects.
	useEffect(() => {
		if (isCollapsed) setProjectFilterQuery("");
	}, [isCollapsed]);

	// Local project order — syncs from groups, updated on drag end
	const [projectOrder, setProjectOrder] = useState(() =>
		groups.map((p) => p.id),
	);
	useEffect(() => {
		setProjectOrder((current) => {
			const next = groups.map((p) => p.id);
			return next.length === current.length &&
				next.every((id, index) => id === current[index])
				? current
				: next;
		});
	}, [groups]);

	const orderedGroups = useMemo(() => {
		const byId = new Map(groups.map((g) => [g.id, g]));
		return orderProjectsByGroup(
			projectOrder
				.map((id) => byId.get(id))
				.filter((g): g is DashboardSidebarProject => g != null),
			projectGroups,
		);
	}, [groups, projectOrder, projectGroups]);

	// Sort, then filter, as derived views: `orderedGroups` and the persisted
	// tabOrder stay untouched, so Manual restores the drag order exactly.
	const sortedGroups = useMemo(
		() =>
			sortMode === "manual"
				? orderedGroups
				: sortDashboardSidebarProjects(orderedGroups, sortMode),
		[sortMode, orderedGroups],
	);
	const hostFilteredGroups = useMemo(
		() => filterDashboardSidebarProjectsByHost(sortedGroups, hostFilter),
		[sortedGroups, hostFilter],
	);
	const displayedPinnedWorkspaces = useMemo(
		() =>
			hostFilter === "all"
				? pinnedWorkspaces
				: pinnedWorkspaces.filter((workspace) =>
						matchesHostFilter(workspace, hostFilter),
					),
		[pinnedWorkspaces, hostFilter],
	);
	const displayedSessionWorkspaces = useMemo(
		() =>
			hostFilter === "all"
				? sessionWorkspaces
				: sessionWorkspaces.filter((workspace) =>
						matchesHostFilter(workspace, hostFilter),
					),
		[sessionWorkspaces, hostFilter],
	);
	const displayedGroups = useMemo(
		() =>
			filterDashboardSidebarProjects(hostFilteredGroups, projectFilterQuery),
		[hostFilteredGroups, projectFilterQuery],
	);
	const displayedHiddenProjects = useMemo(
		() =>
			filterDashboardSidebarHiddenProjects(hiddenProjects, projectFilterQuery),
		[hiddenProjects, projectFilterQuery],
	);
	const trimmedFilterQuery = projectFilterQuery.trim();
	const isFilterActive = trimmedFilterQuery !== "" || hostFilter !== "all";
	const isHiddenProjectMatchShown =
		trimmedFilterQuery !== "" &&
		!workspacesListCollapsed &&
		displayedHiddenProjects.length > 0;
	const hasNoMatches =
		displayedGroups.length === 0 && !isHiddenProjectMatchShown;
	// The sort modes only reorder rows inside a project, so the project list
	// is still the manual order and stays draggable; only a filter, which
	// hides projects outright, makes a project drop unsafe to commit.
	const isProjectDragDisabled = isFilterActive;
	const isChildDragDisabled = sortMode !== "manual" || isFilterActive;
	useBlockedDragNotice({
		reason: isFilterActive ? "filter" : sortMode !== "manual" ? "sort" : null,
		onSwitchToManualOrder: () => setSidebarProjectSortMode("manual"),
		onClearFilter: () => {
			setProjectFilterQuery("");
			setSidebarProjectHostFilter("all");
		},
	});

	// Sorted but unfiltered, so ⌘1–⌘9 targets stay put while typing a query.
	// The filtered view expands matches through derived objects, so a jump
	// must not toggle the persisted collapse state while it is active.
	const workspaceShortcutLabels = useDashboardSidebarShortcuts(
		sortedGroups,
		sessionWorkspaces,
		sessionChildren,
		{ revealCollapsed: !isFilterActive, pinnedWorkspaces },
	);
	const collapsedProjectGroupIds = useMemo(
		() =>
			new Set(
				projectGroups
					.filter((group) => group.isCollapsed)
					.map((group) => group.id),
			),
		[projectGroups],
	);
	const sessionsLaneCollapsed = useSidebarSectionsCollapseStore(
		(s) => s.collapsed.sessions,
	);
	// Scoped to what the sidebar actually shows: select-all and range-select
	// must not reach rows a filter or a collapse is hiding.
	const selectableWorkspaceIds = useMemo(
		() =>
			collectSelectableWorkspaceIds([
				...displayedGroups.map((project) => ({
					isCollapsed:
						(project.groupId === null
							? workspacesListCollapsed
							: collapsedProjectGroupIds.has(project.groupId)) ||
						project.isCollapsed,
					children: project.children,
				})),
				{ isCollapsed: sessionsLaneCollapsed, children: sessionChildren },
			]),
		[
			displayedGroups,
			sessionChildren,
			sessionsLaneCollapsed,
			workspacesListCollapsed,
			collapsedProjectGroupIds,
		],
	);

	// Every workspace the sidebar can render (pinned, sessions, project rows) —
	// the status provider fans out bindings queries and event subscriptions for
	// these once, instead of per row. Deliberately unfiltered so subscriptions
	// don't churn per keystroke.
	const { workspaces: cloudWorkspaces, isFresh: isCloudListFresh } =
		useCloudWorkspaces();
	const pruneWorkspaceSeen = useNotificationStore(
		(state) => state.pruneWorkspaceSeen,
	);
	useEffect(() => {
		if (!cloudWorkspaces || !isCloudListFresh) return;
		const live = new Set(cloudWorkspaces.map((cloud) => cloud.id));
		for (const id of Object.keys(
			useNotificationStore.getState().workspaceSeenAt,
		)) {
			if (!live.has(id)) pruneWorkspaceSeen(id);
		}
	}, [cloudWorkspaces, isCloudListFresh, pruneWorkspaceSeen]);

	const statusWorkspaces = useMemo<SidebarStatusWorkspaceRef[]>(() => {
		const byId = new Map<string, SidebarStatusWorkspaceRef>();
		for (const workspace of pinnedWorkspaces) {
			byId.set(workspace.id, { id: workspace.id, hostId: workspace.hostId });
		}
		for (const workspace of sessionWorkspaces) {
			byId.set(workspace.id, { id: workspace.id, hostId: workspace.hostId });
		}
		for (const project of orderedGroups) {
			for (const workspace of getProjectChildrenWorkspaces(project.children)) {
				byId.set(workspace.id, { id: workspace.id, hostId: workspace.hostId });
			}
		}
		for (const cloud of cloudWorkspaces ?? []) {
			byId.set(cloud.id, {
				id: cloud.id,
				hostId: cloud.id,
				reportedStatus: cloud.agentStatus ?? null,
				reportedAt: cloud.agentStatusAt?.getTime() ?? null,
			});
		}
		return [...byId.values()];
	}, [pinnedWorkspaces, sessionWorkspaces, orderedGroups, cloudWorkspaces]);

	const activeProject = useMemo(() => {
		if (!activeWorkspaceId) return null;
		// A pinned active workspace renders outside its project group, so
		// resolve its project by id instead.
		const pinned = pinnedWorkspaces.find(
			(workspace) => workspace.id === activeWorkspaceId,
		);
		if (pinned) {
			return groups.find((project) => project.id === pinned.projectId) ?? null;
		}
		for (const project of groups) {
			for (const child of project.children) {
				if (
					child.type === "workspace" &&
					child.workspace.id === activeWorkspaceId
				) {
					return project;
				}
				if (child.type === "section") {
					for (const ws of child.section.workspaces) {
						if (ws.id === activeWorkspaceId) return project;
					}
				}
			}
		}
		return null;
	}, [groups, pinnedWorkspaces, activeWorkspaceId]);

	// Ordered by priority for the single card slot below — blocking first,
	// then actionable, then nags.
	const paymentFailedCard = usePaymentFailedCard({ surface: "v2" });
	const setupScriptCard = useSetupScriptCard({
		hostUrl: activeHostUrl,
		projectId: activeProject?.id ?? null,
		projectName: activeProject?.name ?? null,
	});
	const gettingStartedCard = useGettingStartedCard();
	const releaseNotesCard = useReleaseNotesCard();
	const isPreviewingReleaseNotes = useReleaseNotesCardStore(
		(s) => s.isPreviewing,
	);
	const hiringCard = useHiringCard({ surface: "v2" });

	const handleReorderProjects = useCallback(
		(
			reordered: string[],
			moved: { projectId: string; groupId: string | null },
		) => {
			const current = orderedGroups.find(
				(project) => project.id === moved.projectId,
			);
			// The icon rail shows no section headers, so a drop there must not
			// move a project to another section.
			if (isCollapsed && current && current.groupId !== moved.groupId) return;
			setProjectOrder(reordered);
			reorderProjects(reordered);
			setProjectGroup(moved.projectId, moved.groupId);
		},
		[reorderProjects, setProjectGroup, orderedGroups, isCollapsed],
	);

	const ungroupedProjects = useMemo(
		() => displayedGroups.filter((project) => project.groupId === null),
		[displayedGroups],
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
					onWorkspaceHover={refreshWorkspacePullRequest}
					onToggleCollapse={toggleProjectCollapsed}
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
							onSortModeChange={setSidebarProjectSortMode}
							hostFilter={isCloudEnabled ? hostFilter : null}
							onHostFilterChange={setSidebarProjectHostFilter}
							filterQuery={projectFilterQuery}
							onFilterQueryChange={setProjectFilterQuery}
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
						onShow={showHiddenProject}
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
	const workspaceList = (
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
					onWorkspaceHover={refreshWorkspacePullRequest}
					onDeleteSection={deleteSection}
					onRenameSection={renameSection}
					onToggleSectionCollapse={toggleSectionCollapsed}
				/>
			}
			onWorkspaceHover={refreshWorkspacePullRequest}
		/>
	);
	const cardSlot = (
		<SidebarCardSlot
			isCollapsed={isCollapsed}
			entries={[
				isPreviewingReleaseNotes ? releaseNotesCard : null,
				paymentFailedCard,
				setupScriptCard,
				gettingStartedCard,
				releaseNotesCard,
				hiringCard,
			]}
		/>
	);

	return (
		<DashboardSidebarSelectionProvider
			availableWorkspaceIds={selectableWorkspaceIds}
			activeWorkspaceId={activeWorkspaceId}
		>
			<DashboardSidebarBulkDeleteMount />
			<DashboardSidebarSectionRenameProvider>
				<DashboardSidebarHoverProvider>
					<DashboardSidebarWorkspaceStatusProvider
						workspaces={statusWorkspaces}
						activeWorkspaceId={activeWorkspaceId}
					>
						{/* Port data comes from the single DashboardSidebarPortsProvider in the
						    dashboard layout, which wraps this sidebar. */}
						<DashboardSidebarHoverCardOverlay>
							<DashboardSidebarDndProvider
								projects={displayedGroups}
								pinnedWorkspaces={pinnedWorkspaces}
								sessionChildren={sessionChildren}
								isSidebarCollapsed={isCollapsed}
								workspaceShortcutLabels={workspaceShortcutLabels}
								onReorderProjects={handleReorderProjects}
								isProjectDragDisabled={isProjectDragDisabled}
								isChildDragDisabled={isChildDragDisabled}
							>
								{isParadevShell ? (
									!isCollapsed && (
										<div
											className="flex h-full flex-col"
											data-workspace-selection-surface
										>
											{!isChatSection && <DashboardSidebarShellHeader />}
											<OverflowFadeContainer
												fadeEdges={["top", "bottom"]}
												className="flex-1 overflow-y-auto hide-scrollbar"
											>
												{isChannelsEnabled && isChatSection && <ChatsSidebar />}
												{!isChatSection && (
													<>
														<DashboardSidebarGithubNotice
															status={githubStatus}
															isCollapsed={isCollapsed}
														/>
														{workspaceList}
													</>
												)}
											</OverflowFadeContainer>
											{cardSlot}
										</div>
									)
								) : (
									<div
										className="flex h-full flex-col border-r border-border bg-sidebar dark:bg-muted/35"
										data-workspace-selection-surface
									>
										<DashboardSidebarHeader isCollapsed={isCollapsed} />

										<OverflowFadeContainer
											fadeEdges={["top", "bottom"]}
											className="flex-1 overflow-y-auto hide-scrollbar"
										>
											<DashboardSidebarGithubNotice
												status={githubStatus}
												isCollapsed={isCollapsed}
											/>
											{isChannelsEnabled && !isCollapsed && <ChatsSidebar />}
											{workspaceList}
										</OverflowFadeContainer>
										{cardSlot}
										<div
											ref={footerRef}
											className={cn(
												isCollapsed
													? "flex flex-col items-center gap-2 py-2"
													: "flex items-center gap-1 p-2",
											)}
										>
											{isCollapsed ? (
												<OrganizationDropdown variant="collapsed" />
											) : (
												<div className="min-w-0 flex-1">
													<OrganizationDropdown variant="expanded" />
												</div>
											)}

											<UpdatesPill isCollapsed={isCollapsed} />
											<ParadevAnywhereButton
												variant="footer"
												side={isCollapsed ? "right" : "top"}
												anchorRef={isCollapsed ? undefined : footerRef}
											/>
											<Tooltip delayDuration={300}>
												<TooltipTrigger asChild>
													<button
														type="button"
														aria-label={t({
															message: "Settings",
														})}
														onClick={() =>
															navigate({ to: "/settings/account" })
														}
														className={cn(
															"flex size-8 shrink-0 items-center justify-center rounded-md transition-colors",
															isSettingsOpen
																? "bg-fill-selected text-muted-foreground"
																: "text-muted-foreground hover:bg-fill-hover",
														)}
													>
														<HiOutlineCog6Tooth className="size-3.5" />
													</button>
												</TooltipTrigger>
												<TooltipContent side={isCollapsed ? "right" : "top"}>
													{settingsHotkey !== "Unassigned"
														? t({
																message: `Settings (${settingsHotkey})`,
															})
														: t({
																message: "Settings",
															})}
												</TooltipContent>
											</Tooltip>
										</div>
									</div>
								)}
							</DashboardSidebarDndProvider>
						</DashboardSidebarHoverCardOverlay>
					</DashboardSidebarWorkspaceStatusProvider>
				</DashboardSidebarHoverProvider>
			</DashboardSidebarSectionRenameProvider>
		</DashboardSidebarSelectionProvider>
	);
});

export const DashboardSidebar = memo(function DashboardSidebar(
	props: DashboardSidebarProps,
) {
	return (
		<DashboardSidebarActionsProvider>
			<DashboardSidebarProjectGroupsProvider>
				<DashboardSidebarContent {...props} />
			</DashboardSidebarProjectGroupsProvider>
		</DashboardSidebarActionsProvider>
	);
});
