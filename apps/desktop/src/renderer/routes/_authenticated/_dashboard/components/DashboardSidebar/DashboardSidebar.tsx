import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useLingui } from "@lingui/react/macro";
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
import { DashboardSidebarCustomLane } from "./components/DashboardSidebarCustomLane";
import { DashboardSidebarGithubNotice } from "./components/DashboardSidebarGithubNotice";
import { DashboardSidebarHeader } from "./components/DashboardSidebarHeader";
import { DashboardSidebarHiddenProjects } from "./components/DashboardSidebarHiddenProjects";
import { DashboardSidebarHoverCardOverlay } from "./components/DashboardSidebarHoverCardOverlay";
import { DashboardSidebarLaneBody } from "./components/DashboardSidebarLaneBody";
import { DashboardSidebarLaneList } from "./components/DashboardSidebarLaneList";
import { DashboardSidebarSectionRenameProvider } from "./components/DashboardSidebarSectionRenameContext";
import { DashboardSidebarSessionsSection } from "./components/DashboardSidebarSessionsSection";
import { DashboardSidebarShellHeader } from "./components/DashboardSidebarShellHeader";
import { DashboardSidebarWorkspacesHeader } from "./components/DashboardSidebarWorkspacesHeader";
import { useGettingStartedCard } from "./components/GettingStartedCard";
import { useSetupScriptCard } from "./components/SetupScriptCard";
import { SortableProjectItem } from "./components/SortableProjectItem";
import { useBlockedDragNotice } from "./hooks/useBlockedDragNotice";
import { useDashboardSidebarData } from "./hooks/useDashboardSidebarData";
import { useDashboardSidebarShortcuts } from "./hooks/useDashboardSidebarShortcuts";
import { useMigrateLegacySidebarFolders } from "./hooks/useMigrateLegacySidebarFolders";
import { DashboardSidebarActionsProvider } from "./providers/DashboardSidebarActionsProvider";
import {
	DashboardSidebarCustomLanesProvider,
	useDashboardSidebarCustomLanes,
	useSyncSidebarItemLookup,
} from "./providers/DashboardSidebarCustomLanesProvider";
import { DashboardSidebarDndProvider } from "./providers/DashboardSidebarDndProvider";
import { DashboardSidebarHoverProvider } from "./providers/DashboardSidebarHoverProvider";
import { DashboardSidebarSelectionProvider } from "./providers/DashboardSidebarSelectionProvider";
import {
	DashboardSidebarWorkspaceStatusProvider,
	type SidebarStatusWorkspaceRef,
} from "./providers/DashboardSidebarWorkspaceStatusProvider";
import type {
	DashboardSidebarCustomLane as CustomLane,
	DashboardSidebarProject,
	DashboardSidebarWorkspace,
} from "./types";
import { collectSelectableWorkspaceIds } from "./utils/collectSelectableWorkspaceIds";
import {
	projectItemKey,
	withoutFiledWorkspaces,
	workspaceItemKey,
} from "./utils/customLanes";
import {
	filterDashboardSidebarHiddenProjects,
	filterDashboardSidebarProjects,
} from "./utils/filterDashboardSidebarProjects";
import {
	filterDashboardSidebarProjectsByHost,
	matchesHostFilter,
} from "./utils/filterDashboardSidebarProjectsByHost";
import { getProjectChildrenWorkspaces } from "./utils/projectChildren";
import { resolveCustomLanes } from "./utils/resolveCustomLanes";
import { sortDashboardSidebarProjects } from "./utils/sortDashboardSidebarProjects";

interface DashboardSidebarProps {
	isCollapsed?: boolean;
}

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
	const {
		lanes: storedLanes,
		laneIdByItemKey,
		placeItems,
	} = useDashboardSidebarCustomLanes();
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
		return projectOrder
			.map((id) => byId.get(id))
			.filter((g): g is DashboardSidebarProject => g != null);
	}, [groups, projectOrder]);

	// Sort, then filter, as derived views: `orderedGroups` and the persisted
	// tabOrder stay untouched, so Manual restores the drag order exactly.
	const sortedGroups = useMemo(
		() =>
			sortMode === "manual"
				? orderedGroups
				: sortDashboardSidebarProjects(orderedGroups, sortMode),
		[sortMode, orderedGroups],
	);
	const isWorkspaceFiled = useCallback(
		(workspaceId: string) => laneIdByItemKey.has(workspaceItemKey(workspaceId)),
		[laneIdByItemKey],
	);
	// A workspace filed in a custom lane leaves its project's list.
	const unfiledSortedGroups = useMemo(
		() =>
			sortedGroups.map((project) => {
				const children = withoutFiledWorkspaces(
					project.children,
					isWorkspaceFiled,
				);
				return children === project.children
					? project
					: { ...project, children };
			}),
		[sortedGroups, isWorkspaceFiled],
	);
	const unfiledSessionChildren = useMemo(
		() => withoutFiledWorkspaces(sessionChildren, isWorkspaceFiled),
		[sessionChildren, isWorkspaceFiled],
	);
	const hostFilteredGroups = useMemo(
		() => filterDashboardSidebarProjectsByHost(unfiledSortedGroups, hostFilter),
		[unfiledSortedGroups, hostFilter],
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
			sessionWorkspaces.filter(
				(workspace) =>
					!isWorkspaceFiled(workspace.id) &&
					(hostFilter === "all" || matchesHostFilter(workspace, hostFilter)),
			),
		[sessionWorkspaces, hostFilter, isWorkspaceFiled],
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
	const customLanes = useMemo(() => {
		const workspacesById = new Map<string, DashboardSidebarWorkspace>();
		for (const project of groups) {
			for (const workspace of getProjectChildrenWorkspaces(project.children)) {
				workspacesById.set(workspace.id, workspace);
			}
		}
		for (const workspace of getProjectChildrenWorkspaces(sessionChildren)) {
			workspacesById.set(workspace.id, workspace);
		}
		const query = trimmedFilterQuery.toLowerCase();
		const resolved = resolveCustomLanes({
			lanes: storedLanes,
			projectsById: new Map(
				displayedGroups.map((project) => [project.id, project]),
			),
			workspacesById,
			isWorkspaceShown: (workspace) =>
				(hostFilter === "all" || matchesHostFilter(workspace, hostFilter)) &&
				workspace.name.toLowerCase().includes(query),
		});
		// A filter shows matches only, so a lane with none is left out.
		return isFilterActive
			? resolved.filter((lane) => lane.items.length > 0)
			: resolved;
	}, [
		storedLanes,
		groups,
		sessionChildren,
		displayedGroups,
		hostFilter,
		trimmedFilterQuery,
		isFilterActive,
	]);
	const unfiledProjects = useMemo(
		() =>
			displayedGroups.filter(
				(project) => !laneIdByItemKey.has(projectItemKey(project.id)),
			),
		[displayedGroups, laneIdByItemKey],
	);
	useSyncSidebarItemLookup(
		useMemo(() => {
			const itemKeys = new Set<string>();
			for (const project of groups) {
				itemKeys.add(projectItemKey(project.id));
				for (const workspace of getProjectChildrenWorkspaces(
					project.children,
				)) {
					itemKeys.add(workspaceItemKey(workspace.id));
				}
			}
			for (const project of hiddenProjects) {
				itemKeys.add(projectItemKey(project.id));
			}
			for (const workspace of sessionWorkspaces) {
				itemKeys.add(workspaceItemKey(workspace.id));
			}
			for (const workspace of pinnedWorkspaces) {
				itemKeys.add(workspaceItemKey(workspace.id));
			}
			return {
				itemKeys,
				pinnedProjectIds: new Map(
					pinnedWorkspaces.map((workspace) => [
						workspace.id,
						workspace.projectId,
					]),
				),
			};
		}, [groups, hiddenProjects, sessionWorkspaces, pinnedWorkspaces]),
	);
	const isHiddenProjectMatchShown =
		trimmedFilterQuery !== "" &&
		!workspacesListCollapsed &&
		displayedHiddenProjects.length > 0;
	const hasNoMatches =
		displayedGroups.length === 0 &&
		customLanes.length === 0 &&
		!isHiddenProjectMatchShown;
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
	const collapsedCustomLaneIds = useMemo(
		() =>
			new Set(
				storedLanes.filter((lane) => lane.isCollapsed).map((lane) => lane.id),
			),
		[storedLanes],
	);
	const sessionsLaneCollapsed = useSidebarSectionsCollapseStore(
		(s) => s.collapsed.sessions,
	);
	// Scoped to what the sidebar actually shows: select-all and range-select
	// must not reach rows a filter or a collapse is hiding.
	const selectableWorkspaceIds = useMemo(
		() =>
			collectSelectableWorkspaceIds([
				...displayedGroups.map((project) => {
					const laneId = laneIdByItemKey.get(projectItemKey(project.id));
					return {
						isCollapsed:
							(laneId === undefined
								? workspacesListCollapsed
								: collapsedCustomLaneIds.has(laneId)) || project.isCollapsed,
						children: project.children,
					};
				}),
				{
					isCollapsed: sessionsLaneCollapsed,
					children: unfiledSessionChildren,
				},
			]),
		[
			displayedGroups,
			unfiledSessionChildren,
			sessionsLaneCollapsed,
			workspacesListCollapsed,
			collapsedCustomLaneIds,
			laneIdByItemKey,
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
		(reordered: string[]) => {
			setProjectOrder(reordered);
			reorderProjects(reordered);
		},
		[reorderProjects],
	);
	const renderCustomLane = (lane: CustomLane) => (
		<DashboardSidebarCustomLane
			lane={lane}
			isSidebarCollapsed={isCollapsed}
			isProjectDragDisabled={isProjectDragDisabled}
			workspaceShortcutLabels={workspaceShortcutLabels}
			onWorkspaceHover={refreshWorkspacePullRequest}
			onToggleProjectCollapse={toggleProjectCollapsed}
		/>
	);

	const projectsLane = (
		<>
			{!isCollapsed && (
				<DashboardSidebarWorkspacesHeader
					sortMode={sortMode}
					onSortModeChange={setSidebarProjectSortMode}
					hostFilter={isCloudEnabled ? hostFilter : null}
					onHostFilterChange={setSidebarProjectHostFilter}
					filterQuery={projectFilterQuery}
					onFilterQueryChange={setProjectFilterQuery}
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
						<SortableProjectItem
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
		<>
			{!isCollapsed && (
				<DashboardSidebarBulkActions
					projects={groups}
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
						onWorkspaceHover={refreshWorkspacePullRequest}
						onDeleteSection={deleteSection}
						onRenameSection={renameSection}
						onToggleSectionCollapse={toggleSectionCollapsed}
					/>
				}
				onWorkspaceHover={refreshWorkspacePullRequest}
			/>
		</>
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
								sessionChildren={unfiledSessionChildren}
								customLanes={customLanes}
								isSidebarCollapsed={isCollapsed}
								workspaceShortcutLabels={workspaceShortcutLabels}
								onReorderProjects={handleReorderProjects}
								onPlaceItems={placeItems}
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
			<DashboardSidebarCustomLanesProvider>
				<DashboardSidebarContent {...props} />
			</DashboardSidebarCustomLanesProvider>
		</DashboardSidebarActionsProvider>
	);
});
