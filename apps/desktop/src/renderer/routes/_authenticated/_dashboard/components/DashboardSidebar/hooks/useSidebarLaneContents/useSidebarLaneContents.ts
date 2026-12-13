import { useCallback, useMemo } from "react";
import type { SidebarProjectHostFilter } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import {
	customLaneKey,
	resolveSidebarLaneOrder,
	useSidebarLaneOrderStore,
} from "renderer/stores/sidebar-lane-order";
import {
	useDashboardSidebarCustomLanes,
	useSyncSidebarItemLookup,
} from "../../providers/DashboardSidebarCustomLanesProvider";
import type {
	DashboardSidebarHiddenProject,
	DashboardSidebarPinnedWorkspace,
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
	DashboardSidebarWorkspace,
} from "../../types";
import {
	projectItemKey,
	withoutFiledWorkspaces,
	workspaceItemKey,
} from "../../utils/customLanes";
import { filterDashboardSidebarProjects } from "../../utils/filterDashboardSidebarProjects";
import {
	filterDashboardSidebarProjectsByHost,
	matchesHostFilter,
} from "../../utils/filterDashboardSidebarProjectsByHost";
import { orderShortcutWorkspaces } from "../../utils/orderShortcutWorkspaces";
import { getProjectChildrenWorkspaces } from "../../utils/projectChildren";
import { resolveCustomLanes } from "../../utils/resolveCustomLanes";

interface SidebarLaneContentsInput {
	projects: DashboardSidebarProject[];
	/** The projects in the order the sidebar shows them. */
	sortedProjects: DashboardSidebarProject[];
	hiddenProjects: DashboardSidebarHiddenProject[];
	pinnedWorkspaces: DashboardSidebarPinnedWorkspace[];
	sessionWorkspaces: DashboardSidebarWorkspace[];
	sessionChildren: DashboardSidebarProjectChild[];
	hostFilter: SidebarProjectHostFilter;
	projectFilterQuery: string;
}

/** Splits the sidebar rows between the built-in lanes and the custom lanes. */
export function useSidebarLaneContents({
	projects,
	sortedProjects,
	hiddenProjects,
	pinnedWorkspaces,
	sessionWorkspaces,
	sessionChildren,
	hostFilter,
	projectFilterQuery,
}: SidebarLaneContentsInput) {
	const { lanes: storedLanes, laneIdByItemKey } =
		useDashboardSidebarCustomLanes();
	const trimmedFilterQuery = projectFilterQuery.trim();
	const isFilterActive = trimmedFilterQuery !== "" || hostFilter !== "all";

	const isWorkspaceFiled = useCallback(
		(workspaceId: string) => laneIdByItemKey.has(workspaceItemKey(workspaceId)),
		[laneIdByItemKey],
	);
	// A workspace filed in a custom lane leaves its project's list.
	const unfiledSortedProjects = useMemo(
		() =>
			sortedProjects.map((project) => {
				const children = withoutFiledWorkspaces(
					project.children,
					isWorkspaceFiled,
				);
				return children === project.children
					? project
					: { ...project, children };
			}),
		[sortedProjects, isWorkspaceFiled],
	);
	const unfiledSessionChildren = useMemo(
		() => withoutFiledWorkspaces(sessionChildren, isWorkspaceFiled),
		[sessionChildren, isWorkspaceFiled],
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
	const displayedProjects = useMemo(
		() =>
			filterDashboardSidebarProjects(
				filterDashboardSidebarProjectsByHost(unfiledSortedProjects, hostFilter),
				projectFilterQuery,
			),
		[unfiledSortedProjects, hostFilter, projectFilterQuery],
	);
	const workspacesById = useMemo(() => {
		const byId = new Map<string, DashboardSidebarWorkspace>();
		for (const project of projects) {
			for (const workspace of getProjectChildrenWorkspaces(project.children)) {
				byId.set(workspace.id, workspace);
			}
		}
		for (const workspace of getProjectChildrenWorkspaces(sessionChildren)) {
			byId.set(workspace.id, workspace);
		}
		return byId;
	}, [projects, sessionChildren]);
	const customLanes = useMemo(() => {
		const query = trimmedFilterQuery.toLowerCase();
		const resolved = resolveCustomLanes({
			lanes: storedLanes,
			projectsById: new Map(
				displayedProjects.map((project) => [project.id, project]),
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
		workspacesById,
		displayedProjects,
		hostFilter,
		trimmedFilterQuery,
		isFilterActive,
	]);
	const laneOrder = useSidebarLaneOrderStore((state) => state.order);
	// Not filtered, so the shortcut targets stay put while a filter is typed.
	const shortcutWorkspaces = useMemo(() => {
		const place = new Map(
			resolveSidebarLaneOrder(
				laneOrder,
				storedLanes.map((lane) => customLaneKey(lane.id)),
			).map((lane, index) => [lane, index]),
		);
		const placeOf = (laneId: string) => place.get(customLaneKey(laneId)) ?? 0;
		return orderShortcutWorkspaces({
			customLanes: resolveCustomLanes({
				lanes: [...storedLanes].sort(
					(left, right) => placeOf(left.id) - placeOf(right.id),
				),
				projectsById: new Map(
					unfiledSortedProjects.map((project) => [project.id, project]),
				),
				workspacesById,
				isWorkspaceShown: () => true,
			}),
			unfiledProjects: unfiledSortedProjects.filter(
				(project) => !laneIdByItemKey.has(projectItemKey(project.id)),
			),
			unfiledSessions: sessionWorkspaces.filter(
				(workspace) => !isWorkspaceFiled(workspace.id),
			),
		});
	}, [
		laneOrder,
		storedLanes,
		unfiledSortedProjects,
		workspacesById,
		laneIdByItemKey,
		sessionWorkspaces,
		isWorkspaceFiled,
	]);
	const unfiledProjects = useMemo(
		() =>
			displayedProjects.filter(
				(project) => !laneIdByItemKey.has(projectItemKey(project.id)),
			),
		[displayedProjects, laneIdByItemKey],
	);
	useSyncSidebarItemLookup(
		useMemo(() => {
			const itemKeys = new Set<string>();
			for (const project of projects) {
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
		}, [projects, hiddenProjects, sessionWorkspaces, pinnedWorkspaces]),
	);

	return {
		displayedProjects,
		unfiledProjects,
		customLanes,
		displayedSessionWorkspaces,
		unfiledSessionChildren,
		unfiledSortedProjects,
		shortcutWorkspaces,
	};
}
