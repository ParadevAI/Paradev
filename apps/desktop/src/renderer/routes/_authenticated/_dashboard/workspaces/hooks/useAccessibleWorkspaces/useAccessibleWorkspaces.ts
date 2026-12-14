import { useLingui } from "@lingui/react/macro";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useLiveQuery } from "@tanstack/react-db";
import { useQueries } from "@tanstack/react-query";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useMemo } from "react";
import { resolveProjectIconUrl } from "renderer/hooks/host-projects/resolveProjectIconUrl";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import {
	TERMINAL_AGENT_BINDINGS_QUERY_KEY_PREFIX,
	type TerminalAgentBinding,
} from "renderer/hooks/host-service/useTerminalAgentBindings";
import { deriveTerminalAgentStatus } from "renderer/hooks/host-service/useTerminalAgentStatuses";
import { useHostWorkspacesSource } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import { useKnownHosts } from "renderer/hooks/known-hosts/useKnownHosts";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { useQueryCacheData } from "renderer/hooks/useQueryCacheData";
import { useRelayUrl } from "renderer/hooks/useRelayUrl";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { hostQueryFn } from "renderer/lib/hostQueryFn";
import {
	DASHBOARD_SIDEBAR_PULL_REQUEST_QUERY_KEY_PREFIX,
	derivePullRequestQueryTargets,
} from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarData/derivePullRequestQueryTargets";
import { useCloudPullRequests } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudPullRequests";
import { useCloudWorkspaceRepositories } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudWorkspaceRepositories";
import {
	EMPTY_CLOUD_SIDEBAR,
	useCloudSidebarStore,
} from "renderer/routes/_authenticated/_dashboard/stores/cloudSidebarStore";
import {
	PROJECT_FILTER_SESSIONS,
	type V2WorkspacesWhereFilter,
	WHERE_FILTER_ANYWHERE,
	WHERE_FILTER_CLOUD,
	WHERE_FILTER_THIS_DEVICE,
} from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { isSidebarWorkspaceVisible } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useNotificationStore } from "renderer/stores/notifications";
import { type PaneStatus, pickHigherStatus } from "shared/tabs-types";
import { buildCloudAccessibleWorkspaces } from "./buildCloudAccessibleWorkspaces";
import type {
	AccessibleV2Workspace,
	WorkspaceCreatorOption,
	WorkspaceDiffStats,
	WorkspaceHostFilterOption,
	WorkspaceHostType,
	WorkspaceProjectOption,
	WorkspacePrSummary,
} from "./types";

export type {
	AccessibleV2Workspace,
	V2WorkspaceSeenMarks,
	WorkspaceCreatorOption,
	WorkspaceDiffStats,
	WorkspaceHostFilterOption,
	WorkspaceHostType,
	WorkspacePrChecksStatus,
	WorkspaceProjectOption,
	WorkspacePrReviewDecision,
	WorkspacePrState,
	WorkspacePrSummary,
} from "./types";

interface UseAccessibleV2WorkspacesResult {
	all: AccessibleV2Workspace[];
	/** Row-source settlement — gates empty states only, never rendered rows. */
	isReady: boolean;
	hostOptions: WorkspaceHostFilterOption[];
	projectOptions: WorkspaceProjectOption[];
	creatorOptions: WorkspaceCreatorOption[];
	hostsById: Map<
		string,
		{ hostName: string; isOnline: boolean; isLocal: boolean }
	>;
	projectsById: Map<string, { projectName: string; iconUrl: string | null }>;
	/** The org can have cloud workspaces, so "Cloud" is a place to filter by. */
	cloudEnabled: boolean;
}

interface UseAccessibleV2WorkspacesOptions {
	searchQuery?: string;
	/** Omitted = every host plus the cloud (programmatic callers like the palette). */
	whereFilter?: V2WorkspacesWhereFilter;
	/** Empty/omitted = all projects. May contain PROJECT_FILTER_SESSIONS. */
	projectFilters?: string[];
	/** Creator user ids; empty/omitted = any creator. */
	creatorFilters?: string[];
	/**
	 * Also surface archived tombstones (with `archivedAt` set). Requires a
	 * where filter — the archived fetch rides the scoped host source.
	 */
	includeArchived?: boolean;
	/**
	 * Where pull requests, agent status and diff totals come from. `full`
	 * queries each host for all three, and `status` leaves out diff totals.
	 * `cached` queries no host: it reads what the sidebar already loaded, so
	 * only sidebar workspaces have any, and it shares the sidebar's cloud
	 * pull request query. Defaults to `full` with a where filter and to none
	 * without one.
	 */
	liveState?: "full" | "status" | "cached";
}

function workspaceMatchesSearch(
	workspace: AccessibleV2Workspace,
	searchQuery: string,
): boolean {
	if (!searchQuery.trim()) return true;
	const query = searchQuery.trim().toLowerCase();
	return (
		workspace.name.toLowerCase().includes(query) ||
		(workspace.projectName ?? "Sessions").toLowerCase().includes(query) ||
		workspace.branch.toLowerCase().includes(query) ||
		workspace.hostName.toLowerCase().includes(query) ||
		(workspace.createdByName ?? "").toLowerCase().includes(query) ||
		(workspace.pr ? `#${workspace.pr.prNumber}`.includes(query) : false) ||
		(workspace.pr?.title.toLowerCase().includes(query) ?? false)
	);
}

function matchesProjectFilters(
	workspace: AccessibleV2Workspace,
	projectFilters: string[],
): boolean {
	if (projectFilters.length === 0) return true;
	if (workspace.projectId === null) {
		return projectFilters.includes(PROJECT_FILTER_SESSIONS);
	}
	return projectFilters.includes(workspace.projectId);
}

function matchesCreatorFilters(
	workspace: AccessibleV2Workspace,
	creatorFilters: string[],
): boolean {
	if (creatorFilters.length === 0) return true;
	return (
		workspace.createdByUserId != null &&
		creatorFilters.includes(workspace.createdByUserId)
	);
}

// useQueries returns a fresh array each render; key the map on a content
// fingerprint so its identity only changes when the entries do.
function useStableByWorkspaceId<T>(entries: [string, T][]): Map<string, T> {
	const fingerprint = useMemo(
		() => JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b))),
		[entries],
	);
	return useMemo<Map<string, T>>(
		() => new Map(JSON.parse(fingerprint) as [string, T][]),
		[fingerprint],
	);
}

export const V2_WORKSPACES_PULL_REQUEST_QUERY_KEY_PREFIX = [
	"v2-workspaces",
	"pull-requests",
] as const;

export function useAccessibleWorkspaces(
	options: UseAccessibleV2WorkspacesOptions = {},
): UseAccessibleV2WorkspacesResult {
	const { t } = useLingui();
	const searchQuery = options.searchQuery ?? "";
	const projectFilters = options.projectFilters ?? [];
	const creatorFilters = options.creatorFilters ?? [];
	const includeArchived = options.includeArchived ?? false;
	const { data: session } = authClient.useSession();
	const collections = useCollections();
	const { machineId, activeHostUrl } = useLocalHostService();
	const relayUrl = useRelayUrl();

	// Per-window org. Every row below is filtered against this id, and the rows
	// are served by the window's own host service — so reading the shared
	// session's org here drops all of them in any window that switched, and the
	// dashboard renders empty.
	const activeOrganizationId = useActiveOrganizationId();
	const currentUserId = session?.user?.id ?? null;

	// A flag still resolving counts as on: the cloud list waits for it itself,
	// so nothing fetches early, and a "Cloud" deep link doesn't flash every
	// host's rows first.
	const cloudFlag = useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES);
	const cloudEnabled = cloudFlag !== false && activeOrganizationId !== null;
	// "Cloud" in an org without cloud reads as Anywhere (the header labels it
	// the same way) rather than an empty list with no option to leave.
	const whereFilter =
		options.whereFilter === WHERE_FILTER_CLOUD && !cloudEnabled
			? WHERE_FILTER_ANYWHERE
			: options.whereFilter;
	const includesCloud =
		cloudEnabled &&
		(whereFilter === undefined ||
			whereFilter === WHERE_FILTER_ANYWHERE ||
			whereFilter === WHERE_FILTER_CLOUD);
	const includesHosts = whereFilter !== WHERE_FILTER_CLOUD;

	// With a specific device filter (the page), rows come from a single
	// `workspace.list` against that host — no fan-out, so ten idle hosts can't
	// slow down or silently thin out the list. "Anywhere" is the user opting
	// into that fan-out: the scoped source runs unscoped (undefined), sharing
	// query keys with the provider so nothing fetches twice, and archived
	// tombstones still ride along. Without a filter (palette, dev seeding),
	// rows come from the provider's already-running fan-out; "Cloud" needs no
	// host at all. Both hooks always run per the rules of hooks; the unused
	// one is passed null / left unread and does no work of its own.
	const scopedHostId =
		whereFilter === undefined || whereFilter === WHERE_FILTER_CLOUD
			? null
			: whereFilter === WHERE_FILTER_ANYWHERE
				? undefined
				: whereFilter === WHERE_FILTER_THIS_DEVICE
					? machineId
					: whereFilter;
	const scopedSource = useHostWorkspacesSource(scopedHostId, {
		includeArchived,
	});
	const fanoutSource = useHostWorkspaces();
	const hostSource = whereFilter === undefined ? fanoutSource : scopedSource;
	const { cache: hostWorkspacesCache } = hostSource;
	// A cloud workspace's rows come from the cloud list, never from its
	// sandbox's host rows: the open workspace's sandbox is a host too.
	const usesFanout = hostSource === fanoutSource;
	const hostWorkspaces = useMemo(() => {
		if (!includesHosts) return [];
		const rows =
			usesFanout && includeArchived
				? [...hostSource.workspaces, ...hostSource.archivedWorkspaces]
				: hostSource.workspaces;
		return rows.filter(
			(workspace) => !hostWorkspacesCache.isSandboxHost(workspace.hostId),
		);
	}, [
		includesHosts,
		usesFanout,
		includeArchived,
		hostSource.workspaces,
		hostSource.archivedWorkspaces,
		hostWorkspacesCache,
	]);

	const { hosts: hostRows } = useKnownHosts();

	const { data: hostMemberRows = [] } = cloudTrpc.host.listMembers.useQuery(
		undefined,
		{},
	);
	const userHostRows = useMemo(
		() => hostMemberRows.filter((row) => row.userId === currentUserId),
		[hostMemberRows, currentUserId],
	);

	// Projects are fully local — the host fan-out is the identity source.
	const { projects: hostProjects } = useHostProjects();

	const { data: sidebarStateRows = [] } = useLiveQuery(
		(q) =>
			q
				.from({ sidebarState: collections.workspaceLocalState })
				.select(({ sidebarState }) => ({
					workspaceId: sidebarState.workspaceId,
					isHidden: sidebarState.sidebarState.isHidden,
				})),
		[collections],
	);

	const { data: memberRows = [] } = cloudTrpc.organization.listMembers.useQuery(
		undefined,
		{},
	);
	const creatorRows = useMemo(
		() => memberRows.map((member) => member.user),
		[memberRows],
	);

	// Reproduces the former Electric join: workspaces scoped to the active org,
	// inner-joined to hosts the current user can access (v2UsersHosts), their
	// project, and left-joined sidebar/creator metadata.
	const rows = useMemo(() => {
		if (activeOrganizationId == null || currentUserId == null) return [];
		const hostsById = new Map(hostRows.map((host) => [host.machineId, host]));
		const projectsById = new Map(
			hostProjects.map((project) => [project.projectKey, project]),
		);
		const sidebarStateByWorkspaceId = new Map(
			sidebarStateRows.map((row) => [row.workspaceId, row]),
		);
		const creatorsById = new Map(
			creatorRows.map((creator) => [creator.id, creator]),
		);
		const hostNameFor = (hostId: string) =>
			hostsById.get(hostId)?.name ??
			(hostId === machineId
				? t({
						message: "This device",
					})
				: t({
						message: "Unknown device",
					}));

		type AccessibleRowDraft = {
			id: string;
			name: string;
			branch: string;
			type: "local" | "worktree" | "session";
			createdAt: Date;
			createdByUserId: string | null;
			createdByName: string | null;
			createdByImage: string | null;
			projectId: string | null;
			projectName: string | null;
			projectIconUrl: string | null;
			hostId: string;
			hostName: string;
			hostIsOnline: boolean;
			sidebarWorkspaceId: string | null;
			sidebarIsHidden: boolean;
			archivedAt: number | null;
			archiveReason: "merged" | "deleted" | "user" | null;
		};
		return hostWorkspaces.flatMap((workspace): AccessibleRowDraft[] => {
			if (workspace.organizationId !== activeOrganizationId) return [];
			// A host-served row is its own proof of existence and access — the
			// host answered this caller's credentials.
			const host = hostsById.get(workspace.hostId);
			const sidebarState = sidebarStateByWorkspaceId.get(workspace.id);
			const creator = workspace.createdByUserId
				? creatorsById.get(workspace.createdByUserId)
				: undefined;
			const shared = {
				id: workspace.id,
				name: workspace.name,
				branch: workspace.branch,
				type: workspace.type,
				createdAt: workspace.createdAt,
				createdByUserId: workspace.createdByUserId,
				createdByName: creator?.name ?? null,
				createdByImage: creator?.image ?? null,
				hostId: workspace.hostId,
				hostName: hostNameFor(workspace.hostId),
				hostIsOnline: host?.isOnline ?? workspace.hostReachable,
				sidebarWorkspaceId: sidebarState?.workspaceId ?? null,
				sidebarIsHidden: sidebarState?.isHidden ?? false,
				archivedAt: workspace.archivedAt ?? null,
				archiveReason: workspace.archiveReason ?? null,
			};
			// Session workspaces (null projectId) skip the project join and
			// group under the "Sessions" pseudo-project.
			if (workspace.projectId === null) {
				return [
					{
						...shared,
						projectId: null,
						projectName: null,
						projectIconUrl: null,
					},
				];
			}
			const project = projectsById.get(workspace.projectId);
			if (!project) return [];
			return [
				{
					...shared,
					projectId: project.projectKey,
					projectName: project.name,
					projectIconUrl: resolveProjectIconUrl({
						icon: project.icon,
						repoOwner: project.repoOwner,
					}),
				},
			];
		});
	}, [
		activeOrganizationId,
		currentUserId,
		machineId,
		hostWorkspaces,
		hostRows,
		hostProjects,
		sidebarStateRows,
		creatorRows,
		t,
	]);

	// The authoritative link lives in host.db (`workspace.pullRequestId`), not
	// any collection. With host-scoped rows this derives a single target
	// ("Anywhere" derives one per host with visible rows); a client-side
	// `repositoryId::branch` map mistracks on fork branch collisions. A caller
	// that renders no live state (dev seeding) skips the queries entirely
	// rather than fanning them out per host.
	const liveState =
		options.liveState ?? (whereFilter !== undefined ? "full" : null);
	const queriesHosts = liveState === "full" || liveState === "status";
	const pullRequestQueryTargets = useMemo(
		() =>
			!queriesHosts
				? []
				: derivePullRequestQueryTargets({
						activeHostUrl,
						hosts: hostRows,
						machineId,
						relayUrl,
						workspaces: rows,
					}),
		[queriesHosts, activeHostUrl, hostRows, machineId, relayUrl, rows],
	);

	const pullRequestQueries = useQueries({
		queries: pullRequestQueryTargets.map((target) => ({
			// Host identity only — see getDashboardSidebarPullRequestQueryKey:
			// URL or membership in the key cold-starts the cache on every
			// port change / workspace add/remove.
			queryKey: [
				...V2_WORKSPACES_PULL_REQUEST_QUERY_KEY_PREFIX,
				target.organizationId,
				target.machineId,
			] as const,
			refetchInterval: 10_000,
			enabled: target.hostUrl !== null,
			queryFn: hostQueryFn(target.hostUrl, (hostUrl) =>
				getHostServiceClientByUrl(hostUrl).pullRequests.getByWorkspaces.query({
					workspaceIds: target.workspaceIds,
				}),
			),
		})),
	});

	// The host is the sole PR source: its snapshot already carries the full
	// 5-valued state (incl. merge queue), review decision, and checks — the
	// old cloud Electric join re-derived a worse 4-valued state and could
	// never match sessions or repo-unmatched projects.
	const cachedPullRequests = useQueryCacheData<
		NonNullable<(typeof pullRequestQueries)[number]["data"]>
	>(DASHBOARD_SIDEBAR_PULL_REQUEST_QUERY_KEY_PREFIX, liveState === "cached");
	const prSummaryEntries = useMemo<[string, WorkspacePrSummary][]>(() => {
		const entries: [string, WorkspacePrSummary][] = [];
		const results =
			liveState === "cached"
				? cachedPullRequests
				: pullRequestQueries.map((query) => query.data);
		for (const data of results) {
			if (!data) continue;
			for (const row of data.workspaces) {
				const pr = row.pullRequest;
				if (!pr) continue;
				entries.push([
					row.workspaceId,
					{
						prNumber: pr.number,
						title: pr.title,
						url: pr.url,
						state: pr.state,
						checksStatus: pr.checksStatus,
						reviewDecision: pr.reviewDecision ?? "pending",
						checks: pr.checks.map((check) => ({
							name: check.name,
							status: check.status,
							url: check.url ?? undefined,
						})),
						mergedAt: pr.mergedAt,
					},
				]);
			}
		}
		return entries;
	}, [liveState, cachedPullRequests, pullRequestQueries]);
	const prByWorkspaceId = useStableByWorkspaceId(prSummaryEntries);

	// Live agent status, one host-wide query per host — never per workspace
	// (a 100-row board must not fan out 100 binding queries).
	const terminalAgentQueries = useQueries({
		queries: pullRequestQueryTargets.map((target) => ({
			queryKey: [
				"v2-workspaces",
				"terminal-agents",
				target.organizationId,
				target.machineId,
			] as const,
			refetchInterval: 10_000,
			enabled: target.hostUrl !== null,
			queryFn: hostQueryFn(target.hostUrl, (hostUrl) =>
				getHostServiceClientByUrl(hostUrl).terminalAgents.list.query(),
			),
		})),
	});
	// Batched totals, one query per host (mirrors the PR/agent queries above).
	// Slower cadence: totals only feed row chips, not the Changes tab.
	const diffStatsQueries = useQueries({
		queries: (liveState === "full" ? pullRequestQueryTargets : []).map(
			(target) => ({
				queryKey: [
					"v2-workspaces",
					"diff-stats",
					target.organizationId,
					target.machineId,
				] as const,
				refetchInterval: 30_000,
				enabled: target.hostUrl !== null,
				queryFn: hostQueryFn(target.hostUrl, (hostUrl) =>
					getHostServiceClientByUrl(hostUrl).git.getDiffStatsByWorkspaces.query(
						{
							// Server caps the batch at 500 (MAX_DIFF_STATS_BATCH); rows
							// beyond it simply show no stats rather than failing the call.
							workspaceIds: target.workspaceIds.slice(0, 500),
						},
					),
				),
			}),
		),
	});
	const diffStatsEntries = useMemo<[string, WorkspaceDiffStats][]>(() => {
		const entries: [string, WorkspaceDiffStats][] = [];
		for (const query of diffStatsQueries) {
			for (const row of query.data?.workspaces ?? []) {
				entries.push([
					row.workspaceId,
					{
						additions: row.additions,
						deletions: row.deletions,
						fileCount: row.fileCount,
					},
				]);
			}
		}
		return entries;
	}, [diffStatsQueries]);
	const diffStatsByWorkspaceId = useStableByWorkspaceId(diffStatsEntries);

	const terminalSeenAt = useNotificationStore((state) => state.terminalSeenAt);
	const manualUnread = useNotificationStore((state) => state.manualUnread);
	const cachedBindings = useQueryCacheData<TerminalAgentBinding[]>(
		TERMINAL_AGENT_BINDINGS_QUERY_KEY_PREFIX,
		liveState === "cached",
	);
	const agentActivityEntries = useMemo<
		[
			string,
			{
				status: PaneStatus;
				lastEventAt: number;
				terminals: Array<{ terminalId: string; lastEventAt: number }>;
			},
		][]
	>(() => {
		const byWorkspace = new Map<
			string,
			{
				status: PaneStatus;
				lastEventAt: number;
				terminals: Array<{ terminalId: string; lastEventAt: number }>;
			}
		>();
		const bindingLists =
			liveState === "cached"
				? cachedBindings
				: terminalAgentQueries.map((query) => query.data ?? []);
		for (const bindings of bindingLists) {
			for (const binding of bindings) {
				const status = deriveTerminalAgentStatus({
					lastEventType: binding.lastEventType,
					lastEventAt: binding.lastEventAt,
					lastSeenAt: terminalSeenAt[binding.terminalId],
				});
				const prev = byWorkspace.get(binding.workspaceId) ?? {
					status: "idle" as PaneStatus,
					lastEventAt: 0,
					terminals: [],
				};
				prev.status = pickHigherStatus(prev.status, status);
				prev.lastEventAt = Math.max(prev.lastEventAt, binding.lastEventAt);
				prev.terminals.push({
					terminalId: binding.terminalId,
					lastEventAt: binding.lastEventAt,
				});
				byWorkspace.set(binding.workspaceId, prev);
			}
		}
		return [...byWorkspace.entries()];
	}, [liveState, cachedBindings, terminalAgentQueries, terminalSeenAt]);
	const agentActivityByWorkspaceId =
		useStableByWorkspaceId(agentActivityEntries);

	const hostEnriched = useMemo<AccessibleV2Workspace[]>(
		() =>
			rows.map((row) => {
				const hostType: WorkspaceHostType =
					row.hostId === machineId ? "local-device" : "remote-device";
				const isInSidebar =
					isSidebarWorkspaceVisible({ isHidden: row.sidebarIsHidden }) &&
					row.sidebarWorkspaceId != null;
				const activity = agentActivityByWorkspaceId.get(row.id);
				// A manual unread mark reads as finished-unread, as in the sidebar.
				const agentStatus = pickHigherStatus(
					activity?.status ?? "idle",
					manualUnread[row.id] ? "review" : "idle",
				);
				return {
					id: row.id,
					name: row.name,
					branch: row.branch,
					type: row.type,
					createdAt: new Date(row.createdAt),
					createdByUserId: row.createdByUserId,
					createdByName: row.createdByName,
					createdByImage: row.createdByImage,
					isCreatedByCurrentUser:
						currentUserId != null && row.createdByUserId === currentUserId,
					projectId: row.projectId,
					projectName: row.projectName,
					projectIconUrl: row.projectIconUrl,
					hostId: row.hostId,
					hostName: row.hostName,
					hostIsOnline: row.hostIsOnline,
					hostType,
					isInSidebar,
					pr: prByWorkspaceId.get(row.id) ?? null,
					agentStatus,
					lastAgentEventAt: activity?.lastEventAt ?? null,
					diffStats: diffStatsByWorkspaceId.get(row.id) ?? null,
					sandboxStatus: null,
					seenMarks: {
						terminals: activity?.terminals ?? [],
						reportedAt: null,
					},
					archivedAt: row.archivedAt,
					archiveReason: row.archiveReason,
				};
			}),
		[
			rows,
			machineId,
			currentUserId,
			manualUnread,
			prByWorkspaceId,
			agentActivityByWorkspaceId,
			diffStatsByWorkspaceId,
		],
	);

	// Cloud rows come from the cloud list, shared with the sidebar; archived
	// boxes are a separate, opt-in fetch like host tombstones.
	const { workspaces: activeCloudRows, isLoading: cloudLoading } =
		useCloudWorkspaces();
	const { data: archivedCloudRows = [] } =
		cloudTrpc.cloudWorkspace.list.useQuery(
			{ organizationId: activeOrganizationId ?? "", archived: true },
			{ enabled: includesCloud && includeArchived },
		);
	const cloudRows = useMemo(
		() =>
			includesCloud
				? [
						...(activeCloudRows ?? []),
						...(includeArchived ? archivedCloudRows : []),
					]
				: [],
		[includesCloud, activeCloudRows, includeArchived, archivedCloudRows],
	);
	const { primaryRepositoryById: cloudRepoFullNameById } =
		useCloudWorkspaceRepositories({
			organizationId: activeOrganizationId,
			enabled: cloudRows.length > 0,
		});
	// The sidebar holds the same query, so a `cached` caller adds no fetch.
	const { byWorkspace: cloudPullRequestsById } = useCloudPullRequests({
		active:
			liveState !== null && includesCloud && (activeCloudRows?.length ?? 0) > 0,
		archived:
			whereFilter !== undefined &&
			includesCloud &&
			includeArchived &&
			archivedCloudRows.length > 0,
	});
	const cloudSidebarEntries = useCloudSidebarStore((state) =>
		activeOrganizationId
			? (state.byOrganization[activeOrganizationId] ?? EMPTY_CLOUD_SIDEBAR)
					.entries
			: EMPTY_CLOUD_SIDEBAR.entries,
	);
	const workspaceSeenAt = useNotificationStore(
		(state) => state.workspaceSeenAt,
	);
	const cloudProjects = useMemo(
		() =>
			hostProjects.map((project) => ({
				id: project.projectKey,
				name: project.name,
				iconUrl: resolveProjectIconUrl(project),
				githubOwner: project.repoOwner,
				githubRepoName: project.repoName,
			})),
		[hostProjects],
	);
	const cloudEnriched = useMemo(
		() =>
			buildCloudAccessibleWorkspaces({
				cloudWorkspaces: cloudRows,
				userId: currentUserId,
				projects: cloudProjects,
				repoFullNameById: cloudRepoFullNameById,
				pullRequestsById: cloudPullRequestsById,
				sidebarEntries: cloudSidebarEntries,
				workspaceSeenAt,
				manualUnread,
				unknownRepoProjectName: t({ message: "Cloud" }),
				cloudHostName: t({ message: "Cloud" }),
			}),
		[
			cloudRows,
			currentUserId,
			cloudProjects,
			cloudRepoFullNameById,
			cloudPullRequestsById,
			cloudSidebarEntries,
			workspaceSeenAt,
			manualUnread,
			t,
		],
	);

	const enriched = useMemo<AccessibleV2Workspace[]>(() => {
		const deduped = new Map<string, AccessibleV2Workspace>();
		for (const row of [...hostEnriched, ...cloudEnriched]) {
			if (!deduped.has(row.id)) deduped.set(row.id, row);
		}
		return Array.from(deduped.values()).sort(
			(a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
		);
	}, [hostEnriched, cloudEnriched]);

	// An unresolved flag holds the cloud list's query disabled, which reads as
	// not loading; it must not let an empty cloud view settle.
	const isReady =
		(!includesHosts || hostSource.isReady) &&
		(!includesCloud || (cloudFlag !== undefined && !cloudLoading));

	const searchFiltered = useMemo(
		() =>
			enriched.filter((workspace) =>
				workspaceMatchesSearch(workspace, searchQuery),
			),
		[enriched, searchQuery],
	);

	const fullyFiltered = useMemo(
		() =>
			searchFiltered.filter(
				(workspace) =>
					matchesProjectFilters(workspace, projectFilters) &&
					matchesCreatorFilters(workspace, creatorFilters),
			),
		[searchFiltered, projectFilters, creatorFilters],
	);

	// Hosts come straight from the (locally cached) hosts collections so the
	// picker is populated immediately — before the selected host's workspace
	// query answers, and including hosts with zero workspaces. No per-host
	// counts: counting other hosts' workspaces would itself be a fan-out.
	const hostOptions = useMemo<WorkspaceHostFilterOption[]>(() => {
		if (activeOrganizationId == null) return [];
		const accessibleHostIds = new Set(userHostRows.map((row) => row.hostId));
		return hostRows
			.filter(
				(host) =>
					host.organizationId === activeOrganizationId &&
					accessibleHostIds.has(host.machineId),
			)
			.map((host) => ({
				hostId: host.machineId,
				hostName: host.name,
				isOnline: host.isOnline,
				isLocal: host.machineId === machineId,
			}))
			.sort((a, b) => {
				if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
				return a.hostName.localeCompare(b.hostName);
			});
	}, [activeOrganizationId, hostRows, userHostRows, machineId]);

	const projectOptions = useMemo<WorkspaceProjectOption[]>(() => {
		const byProject = new Map<string, WorkspaceProjectOption>();
		for (const workspace of searchFiltered) {
			// Sessions aren't a project; the filter dropdown stays project-only.
			if (workspace.projectId === null) continue;
			const existing = byProject.get(workspace.projectId);
			if (existing) {
				existing.count += 1;
				continue;
			}
			byProject.set(workspace.projectId, {
				projectId: workspace.projectId,
				projectName: workspace.projectName ?? "",
				iconUrl: workspace.projectIconUrl,
				count: 1,
			});
		}
		return Array.from(byProject.values()).sort((a, b) =>
			a.projectName.localeCompare(b.projectName),
		);
	}, [searchFiltered]);

	// Anchored on org members, not the visible rows: a teammate must be
	// filterable even while every one of their workspaces lives on a device
	// this client can't currently reach (rows are host-served, so an offline
	// device — or any remote device in a dev stack — contributes nothing to
	// searchFiltered). Counts still track what's visible; row creators who
	// have left the org keep an entry so their rows stay filterable.
	const creatorOptions = useMemo<WorkspaceCreatorOption[]>(() => {
		const byCreator = new Map<string, WorkspaceCreatorOption>();
		for (const creator of creatorRows) {
			byCreator.set(creator.id, {
				userId: creator.id,
				name: creator.name,
				image: creator.image,
				isCurrentUser: creator.id === currentUserId,
				count: 0,
			});
		}
		for (const workspace of searchFiltered) {
			if (workspace.createdByUserId === null) continue;
			const existing = byCreator.get(workspace.createdByUserId);
			if (existing) {
				existing.count += 1;
				continue;
			}
			byCreator.set(workspace.createdByUserId, {
				userId: workspace.createdByUserId,
				name: workspace.createdByName ?? "Unknown",
				image: workspace.createdByImage,
				isCurrentUser: workspace.isCreatedByCurrentUser,
				count: 1,
			});
		}
		return Array.from(byCreator.values()).sort((a, b) => {
			if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
			return a.name.localeCompare(b.name);
		});
	}, [creatorRows, currentUserId, searchFiltered]);

	const hostsById = useMemo(() => {
		const map = new Map<
			string,
			{ hostName: string; isOnline: boolean; isLocal: boolean }
		>();
		for (const host of hostRows) {
			if (
				activeOrganizationId != null &&
				host.organizationId !== activeOrganizationId
			)
				continue;
			map.set(host.machineId, {
				hostName: host.name,
				isOnline: host.isOnline,
				isLocal: host.machineId === machineId,
			});
		}
		return map;
	}, [hostRows, activeOrganizationId, machineId]);

	const projectsById = useMemo(() => {
		const map = new Map<
			string,
			{ projectName: string; iconUrl: string | null }
		>();
		for (const workspace of enriched) {
			if (workspace.projectId === null) continue;
			if (map.has(workspace.projectId)) continue;
			map.set(workspace.projectId, {
				projectName: workspace.projectName ?? "",
				iconUrl: workspace.projectIconUrl,
			});
		}
		return map;
	}, [enriched]);

	return {
		all: fullyFiltered,
		isReady,
		hostOptions,
		projectOptions,
		creatorOptions,
		hostsById,
		projectsById,
		cloudEnabled,
	};
}
