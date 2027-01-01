import type { TagFolderSettingInput } from "@superset/shared/workspace-tag-folders";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type { HostProjectItem } from "@/hooks/useHostProjects";
import type {
	HostWorkspaceItem,
	HostWorkspacesState,
} from "@/hooks/useHostWorkspaces";
import {
	isPlaceUnreachable,
	type PlaceStatus,
	placeEmptyState,
} from "@/screens/(authenticated)/(home)/utils/placeStatus";
import type { WorkspaceScope } from "@/screens/(authenticated)/(home)/utils/scopeSelection";
import type { TerminalAttention } from "../../hooks/useHostTerminals/attention";
import {
	collapsedProjectKey,
	isPlaceCollapsed,
} from "../../stores/collapsedProjectsStore/collapseKeys";
import type { WorkspaceSort } from "../../stores/workspacesFilterStore/workspacesFilterStore";
import type { HomeListItem } from "../../types";
import {
	buildCloudSection,
	type CloudRepos,
	cloudRowSortTime,
} from "../buildCloudSection";
import { buildHostSection } from "../buildHostSection";
import { mergeProjectSections } from "../mergeProjectSections";
import {
	PINNED_PLACE_ID,
	type PinnedEntry,
	pickPinned,
	pinnedRows,
	withPinnedSection,
} from "../pinnedSection";
import { withNeighbourFlags } from "../withNeighbourFlags";
import {
	type ProjectGroupsOptions,
	withProjectGroups,
} from "../withProjectGroups";

export interface HomeListHost {
	machineId: string;
	name: string;
	lastSeenAt?: number | null;
	isOnline: boolean;
	status: PlaceStatus;
	/** Undefined until the host's list query exists. */
	state: HostWorkspacesState | undefined;
	projects: readonly HostProjectItem[];
	tagSettings: readonly TagFolderSettingInput[];
}

export interface HomeListLabels {
	noProject: string;
	pinned: string;
	/** Heads the projects in no section. */
	projects: string;
}

export interface HomeListInput {
	scope: WorkspaceScope;
	/** The places in scope; the selected one alone under one host. */
	hosts: readonly HomeListHost[];
	/** Cloud's rows after the creator filter; empty where Cloud is not shown. */
	cloudRows: readonly CloudWorkspaceRow[];
	cloudRepos: CloudRepos;
	cloudInPlaces: boolean;
	archived: boolean;
	sort: WorkspaceSort;
	pinnedAt: Readonly<Record<string, number>>;
	/** Null until the collapse store has loaded: everything reads expanded. */
	collapsed: Readonly<Record<string, true>> | null;
	projectGroups: Pick<ProjectGroupsOptions, "groups" | "groupByProject">;
	activityTs: (workspace: HostWorkspaceItem) => number;
	hostAttention: (workspace: HostWorkspaceItem) => TerminalAttention | null;
	cloudAttention: (row: CloudWorkspaceRow) => TerminalAttention | null;
	labels: HomeListLabels;
}

export interface HomeList {
	items: HomeListItem[];
	/** One offline host with nothing cached: the placeholder takes the screen. */
	showOfflinePlaceholder: boolean;
	/** Cloud's rows wait on the repositories before they can be grouped. */
	cloudPending: boolean;
	/** Several places list nothing so far and one of them has not answered. */
	allPlacesLoading: boolean;
}

const isListedOn = (host: HomeListHost) => (workspace: HostWorkspaceItem) =>
	workspace.hostId === host.machineId && workspace.worktreeExists !== false;

const rowsOf = (host: HomeListHost) =>
	(host.state?.workspaces ?? []).filter(isListedOn(host));

export function buildHomeList(input: HomeListInput): HomeList {
	const {
		scope,
		hosts,
		cloudRows,
		cloudRepos,
		archived,
		sort,
		collapsed,
		hostAttention,
		cloudAttention,
		labels,
	} = input;
	const times = new Map<HostWorkspaceItem, number>();
	const activityTs = (workspace: HostWorkspaceItem) => {
		const cached = times.get(workspace);
		if (cached !== undefined) return cached;
		const time = input.activityTs(workspace);
		times.set(workspace, time);
		return time;
	};
	const isCollapsed = (placeId: string, key: string) =>
		!!collapsed?.[collapsedProjectKey(placeId, key)];
	const placeCollapsed = (placeId: string) =>
		collapsed !== null && isPlaceCollapsed(collapsed, placeId);

	const pinned = pickPinned(
		[
			...hosts.flatMap((host) =>
				rowsOf(host).map(
					(workspace): PinnedEntry => ({
						id: workspace.id,
						kind: "host",
						workspace,
						offline: isPlaceUnreachable(host.status),
					}),
				),
			),
			...(archived
				? []
				: cloudRows.map(
						(row): PinnedEntry => ({
							id: row.id,
							kind: "cloud",
							row,
						}),
					)),
		],
		input.pinnedAt,
	);
	const lifted = new Set(pinned.map((entry) => entry.id));

	const merged = scope === "multi";
	const hostSections = new Map(
		hosts.map((host) => [
			host.machineId,
			buildHostSection(
				{
					machineId: host.machineId,
					workspaces: host.state?.workspaces ?? [],
					projects: host.projects,
					tagSettings: host.tagSettings,
					offline: isPlaceUnreachable(host.status),
				},
				{
					sort,
					activityTs,
					rowAttention: hostAttention,
					isCollapsed,
					noProjectName: labels.noProject,
					lifted,
					expandProjects: merged,
				},
			),
		]),
	);

	const selectedHost = scope === "host" ? (hosts[0] ?? null) : null;
	const selectedOffline =
		!!selectedHost && isPlaceUnreachable(selectedHost.status);
	const showOfflinePlaceholder =
		selectedOffline &&
		(hostSections.get(selectedHost.machineId)?.length ?? 0) === 0 &&
		pinned.length === 0;

	const cloudItems = buildCloudSection(cloudRows, cloudRepos, {
		sort,
		archived,
		lifted,
		rowAttention: cloudAttention,
		isCollapsed,
		noProjectName: labels.noProject,
		expandProjects: merged,
	});

	const mergedList =
		scope === "multi"
			? mergeProjectSections(
					[
						...hosts.map((host) => hostSections.get(host.machineId) ?? []),
						...(input.cloudInPlaces ? [cloudItems ?? []] : []),
					],
					{
						sort,
						hostTime: activityTs,
						cloudTime: (row) => cloudRowSortTime(row, sort, archived),
						hostAttention,
						cloudAttention,
						isCollapsed,
					},
				)
			: null;

	const allPlacesLoading =
		mergedList?.length === 0 &&
		pinned.length === 0 &&
		((input.cloudInPlaces && cloudItems === null) ||
			hosts.some(
				(host) =>
					placeEmptyState(host.status, {
						isReady: host.state?.isReady ?? false,
						failed: host.state?.failed ?? false,
					}) === "loading",
			));

	const placeItems = (): HomeListItem[] => {
		if (scope === "cloud") return cloudItems ?? [];
		if (mergedList) return mergedList;
		if (!selectedHost) return [];
		if (showOfflinePlaceholder) {
			return [
				{
					kind: "hostOffline",
					hostName: selectedHost.name,
					lastSeenAt: selectedHost.lastSeenAt,
				},
			];
		}
		const section = hostSections.get(selectedHost.machineId) ?? [];
		if (!selectedOffline) return section;
		return [
			{
				kind: "placeLabel",
				placeId: selectedHost.machineId,
				name: selectedHost.name,
				status: selectedHost.status,
				lastSeenAt: selectedHost.lastSeenAt,
				retry: true,
				first: true,
			},
			...section,
		];
	};

	const built = withProjectGroups(placeItems(), {
		...input.projectGroups,
		ungroupedLabel: labels.projects,
		hostAttention,
		cloudAttention,
	});
	const [head, ...rest] = built;
	// A section label at the top sits close to the chips, as a first host header does.
	const headed =
		head?.kind === "sectionLabel" || head?.kind === "projectGroupHeader"
			? [{ ...head, first: true }, ...rest]
			: built;
	const items = withNeighbourFlags(
		withPinnedSection(headed, {
			label: labels.pinned,
			rows: archived || showOfflinePlaceholder ? [] : pinnedRows(pinned),
			attentions: pinned.map((entry) =>
				entry.kind === "host"
					? hostAttention(entry.workspace)
					: cloudAttention(entry.row),
			),
			collapsed: placeCollapsed(PINNED_PLACE_ID),
		}),
	);

	return {
		items,
		showOfflinePlaceholder,
		cloudPending: cloudItems === null,
		allPlacesLoading,
	};
}
