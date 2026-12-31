import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useArchivedCloudWorkspaces } from "@/hooks/useArchivedCloudWorkspaces";
import {
	itemFromCloudRow,
	useCloudWorkspaceItems,
} from "@/hooks/useCloudWorkspaceItems";
import { useHostsProjects } from "@/hooks/useHostProjects";
import {
	type HostWorkspaceItem,
	useHostsWorkspaces,
} from "@/hooks/useHostWorkspaces";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import type { QueryAnswer } from "@/lib/query";
import { useCloudRepos } from "@/screens/(authenticated)/(home)/home/hooks/useCloudRepos";
import {
	type TerminalAttention,
	type TerminalRowData,
	useHostsTerminals,
} from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { useRefreshHostsPresence } from "@/screens/(authenticated)/(home)/home/hooks/useRefreshHostsPresence";
import {
	useWorkspacesFilterStore,
	type WorkspaceSort,
} from "@/screens/(authenticated)/(home)/home/stores/workspacesFilterStore";
import {
	cloudRepoIconUrl,
	cloudRepoName,
} from "@/screens/(authenticated)/(home)/home/utils/buildCloudSection";
import { useCloudFilters } from "@/screens/(authenticated)/(home)/hooks/useCloudFilters";
import { useRowAttention } from "@/screens/(authenticated)/(home)/hooks/useRowAttention";
import { useScopeSelection } from "@/screens/(authenticated)/(home)/hooks/useScopeSelection";
import {
	isPlaceUnreachable,
	placeStatus,
} from "@/screens/(authenticated)/(home)/utils/placeStatus";
import { workspacePoolAnswer } from "@/screens/(authenticated)/(home)/utils/workspacePoolAnswer";
import { workspaceSortTime } from "@/screens/(authenticated)/(home)/utils/workspaceSortTime";
import { usePinnedWorkspacesStore } from "@/screens/(authenticated)/stores/pinnedWorkspacesStore";
import { orderWorkspaces } from "./utils/orderWorkspaces";

interface ScopedWorkspaceDetail {
	placeName: string;
	projectName: string | null;
	projectIconUrl: string | null;
	attention: TerminalAttention | null;
	creating: boolean;
	/** As on a Home row: the newest activity of the workspace and its sessions. */
	lastActiveAt: number | null;
	/** Its machine cannot answer: listed, but not openable. */
	unreachable: boolean;
	pinned: boolean;
}

interface ScopedWorkspaces {
	/** Pinned first, then newest first by the sort. */
	workspaces: HostWorkspaceItem[];
	detailOf: (workspace: HostWorkspaceItem) => ScopedWorkspaceDetail;
	projectNamesById: ReadonlyMap<string, string>;
	terminalsByWorkspace: ReadonlyMap<string, TerminalRowData[]>;
	/** Whether every list in scope could be read. An empty list is "none" only when answered. */
	answer: QueryAnswer;
	retry: () => void;
}

/**
 * The workspaces of the Home list's scope: every place under All hosts, the
 * selected machine's workspaces, or Cloud's sandboxes. Machines outside the
 * scope are not in memory. The order follows the Home sort unless `sort` is given.
 */
export function useScopedWorkspaces(options?: {
	sort?: WorkspaceSort;
}): ScopedWorkspaces {
	const { t } = useLingui();
	const homeSort = useWorkspacesFilterStore((store) => store.sort);
	const sort = options?.sort ?? homeSort;
	const {
		scope,
		hosts: scopeHosts,
		cloud: cloudSelected,
	} = useScopeSelection();
	const cloudScope = scope === "cloud";
	const cloudInMulti = scope === "multi" && cloudSelected;
	const { workspaces: hostWorkspaces, byHost: workspacesByHost } =
		useHostsWorkspaces(scopeHosts);
	const activeCloudList = useCloudWorkspaceItems();
	const { rows: activeCloud, items: cloudItems } = activeCloudList;
	const cloudFilters = useCloudFilters();
	const archived = cloudScope && cloudFilters.status === "archived";
	const archivedCloudList = useArchivedCloudWorkspaces({ enabled: archived });
	const { workspaces: archivedCloud } = archivedCloudList;
	const { byHost: projectsByHost, isReady: projectsReady } =
		useHostsProjects(scopeHosts);
	const pinnedAt = usePinnedWorkspacesStore((state) => state.pinnedAt);
	const { query: hostsQuery, presenceStatus } = useOrgHosts();
	const cloudRepos = useCloudRepos();
	const hostsById = useMemo(
		() => new Map(scopeHosts.map((host) => [host.machineId, host])),
		[scopeHosts],
	);

	// Same hosts the home list polls, so the query keys are shared and this
	// decorates from cache instead of paying its own fan-out.
	const terminalHosts = useMemo(
		() => scopeHosts.filter((host) => host.isOnline),
		[scopeHosts],
	);
	const { terminalsByWorkspace, attentionByWorkspace } =
		useHostsTerminals(terminalHosts);
	const rowAttention = useRowAttention(attentionByWorkspace);
	const cloudRowsById = useMemo(
		() =>
			new Map([...activeCloud, ...archivedCloud].map((row) => [row.id, row])),
		[activeCloud, archivedCloud],
	);
	const projectsById = useMemo(
		() =>
			new Map(
				[...projectsByHost.values()]
					.flat()
					.map((project) => [project.id, project]),
			),
		[projectsByHost],
	);
	const projectNamesById = useMemo(
		() =>
			new Map(
				[...projectsById.values()].map((project) => [project.id, project.name]),
			),
		[projectsById],
	);

	const workspaces = useMemo(() => {
		const pool = cloudScope
			? (archived ? archivedCloud.map(itemFromCloudRow) : cloudItems).filter(
					(workspace) => cloudFilters.matchesCreator(workspace.createdByUserId),
				)
			: [
					...hostWorkspaces.filter(
						(workspace) => workspace.worktreeExists !== false,
					),
					...(cloudInMulti
						? cloudItems.filter((workspace) =>
								cloudFilters.matchesCreator(workspace.createdByUserId),
							)
						: []),
				];
		return orderWorkspaces(pool, pinnedAt, (workspace) =>
			workspaceSortTime(
				workspace,
				sort,
				terminalsByWorkspace.get(workspace.id)?.map((row) => row.ts),
			),
		);
	}, [
		cloudScope,
		cloudItems,
		archived,
		archivedCloud,
		cloudFilters.matchesCreator,
		hostWorkspaces,
		cloudInMulti,
		pinnedAt,
		sort,
		terminalsByWorkspace,
	]);

	const cloudName = t({ message: "Cloud" });
	const noProjectName = t({ message: "No project" });
	const detailOf = useCallback(
		(workspace: HostWorkspaceItem): ScopedWorkspaceDetail => {
			const host = hostsById.get(workspace.hostId);
			const cloudRow = cloudRowsById.get(workspace.id);
			const project = workspace.projectId
				? projectsById.get(workspace.projectId)
				: undefined;
			const repoFullName =
				!host && cloudRepos.status === "success"
					? cloudRepos.byWorkspace.get(workspace.id)?.fullName
					: undefined;
			const activity = workspaceSortTime(
				workspace,
				"active",
				terminalsByWorkspace.get(workspace.id)?.map((row) => row.ts),
			);
			return {
				placeName: host?.name ?? cloudName,
				projectName: host
					? workspace.projectId && !project && !projectsReady
						? null
						: project?.name || noProjectName
					: cloudRepoName(cloudRepos, workspace.id),
				projectIconUrl: host
					? (project?.iconUrl ?? null)
					: repoFullName
						? cloudRepoIconUrl(repoFullName)
						: null,
				attention: cloudRow
					? rowAttention.cloud(cloudRow)
					: rowAttention.host(workspace),
				creating: cloudRow?.status === "provisioning",
				lastActiveAt: cloudRow
					? (cloudRow.agentStatusAt?.getTime() ?? null)
					: activity > 0
						? activity
						: null,
				unreachable:
					!!host &&
					isPlaceUnreachable(placeStatus(host.isOnline, presenceStatus)),
				pinned: workspace.id in pinnedAt,
			};
		},
		[
			hostsById,
			cloudRowsById,
			projectsById,
			projectsReady,
			terminalsByWorkspace,
			cloudRepos,
			cloudName,
			noProjectName,
			rowAttention,
			presenceStatus,
			pinnedAt,
		],
	);

	const answer = workspacePoolAnswer({
		roster: cloudScope ? null : hostsQuery,
		cloud: archived
			? archivedCloudList
			: cloudScope || cloudInMulti
				? activeCloudList
				: null,
		hosts: scopeHosts.map((host) => ({
			isOnline: host.isOnline,
			state: workspacesByHost.get(host.machineId),
		})),
		presenceStatus,
	});
	const queryClient = useQueryClient();
	const refreshPresence = useRefreshHostsPresence();
	const retry = useCallback(() => {
		void queryClient.invalidateQueries({ queryKey: ["cloud"] });
		void queryClient.invalidateQueries({
			queryKey: ["host-service", "workspaces", "list"],
		});
		void refreshPresence();
	}, [queryClient, refreshPresence]);

	return {
		workspaces,
		detailOf,
		projectNamesById,
		terminalsByWorkspace,
		answer,
		retry,
	};
}
