import type { QueryClient, UseQueryResult } from "@tanstack/react-query";
import { navigationQueryOptions } from "@/hooks/navigationQueryOptions";
import type { HostWorkspaceRow } from "@/lib/host-service/client";

export interface HostWorkspaceItem extends HostWorkspaceRow {
	/** False when the rows are cached and the host stopped answering. */
	hostReachable: boolean;
}

export interface WorkspacesHost {
	organizationId: string;
	machineId: string;
	isOnline: boolean;
}

export const WORKSPACES_REFETCH_INTERVAL_MS = 30_000;

/**
 * Independent of the host's URL, so an offline host keeps its cached rows.
 * A machine can be a host in two organizations, so the key names both.
 */
export function getHostWorkspacesQueryKey(
	machineId: string | null,
	organizationId: string | null,
) {
	return [
		"host-service",
		"workspaces",
		"list",
		machineId,
		organizationId,
	] as const;
}

/** Every organization's list for one machine, for invalidating without the org. */
export function getHostWorkspacesQueryPrefix(machineId: string | null) {
	return ["host-service", "workspaces", "list", machineId] as const;
}

export function removeCachedWorkspace(
	client: QueryClient,
	hostId: string,
	workspaceId: string,
) {
	const lists = client.getQueriesData<HostWorkspaceRow[]>({
		queryKey: getHostWorkspacesQueryPrefix(hostId),
	});
	for (const [queryKey, rows] of lists) {
		if (!rows?.some((row) => row.id === workspaceId)) continue;
		void client.cancelQueries({ queryKey, exact: true });
		client.setQueryData(
			queryKey,
			rows.filter((row) => row.id !== workspaceId),
		);
	}
}

export interface HostWorkspacesState {
	workspaces: HostWorkspaceItem[];
	/**
	 * True once the host answered or failed, or is offline. Gates empty
	 * states only — existing rows always render (cache-first rule).
	 */
	isReady: boolean;
	/** The host could not be asked and there is nothing cached. */
	failed: boolean;
}

const NO_WORKSPACES: HostWorkspaceItem[] = [];

/**
 * react-query's structural sharing treats every Date as changed, and each row
 * has two, so without this an unchanged list notifies every subscriber.
 */
export function shareEqualRows(previous: unknown, next: unknown): unknown {
	if (previous === next) return previous;
	if (previous instanceof Date && next instanceof Date) {
		return previous.getTime() === next.getTime() ? previous : next;
	}
	if (Array.isArray(previous) && Array.isArray(next)) {
		const shared = next.map((value, index) =>
			shareEqualRows(previous[index], value),
		);
		return previous.length === next.length &&
			shared.every((value, index) => value === previous[index])
			? previous
			: shared;
	}
	if (isPlainObject(previous) && isPlainObject(next)) {
		const keys = Object.keys(next);
		const shared: Record<string, unknown> = {};
		for (const key of keys)
			shared[key] = shareEqualRows(previous[key], next[key]);
		return keys.length === Object.keys(previous).length &&
			keys.every((key) => key in previous && shared[key] === previous[key])
			? previous
			: shared;
	}
	return next;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return (
		typeof value === "object" &&
		value !== null &&
		Object.getPrototypeOf(value) === Object.prototype
	);
}

/**
 * One host's `workspace.list`. Only an online host is asked, and only while
 * `polling` (the screen is not covered). The query function never answers for
 * an offline host: a retry runs the newest options, and an empty answer there
 * would replace the cached rows.
 */
export function hostWorkspacesQueryOptions(
	host: WorkspacesHost,
	hostUrl: string,
	list: (hostUrl: string) => Promise<HostWorkspaceRow[]>,
	polling: boolean,
) {
	return {
		queryKey: getHostWorkspacesQueryKey(host.machineId, host.organizationId),
		enabled: host.isOnline && polling,
		...navigationQueryOptions,
		refetchInterval: WORKSPACES_REFETCH_INTERVAL_MS,
		retry: 1,
		networkMode: "always" as const,
		structuralSharing: shareEqualRows,
		queryFn: () => list(hostUrl),
	};
}

/**
 * Each host's own rows by machine id; an offline host keeps its last answer.
 * A host can report another machine's row, which that machine lists itself.
 */
export function combineHostWorkspaces(
	hosts: readonly WorkspacesHost[],
	results: readonly Pick<
		UseQueryResult<HostWorkspaceRow[]>,
		"data" | "isError" | "isSuccess"
	>[],
): Map<string, HostWorkspacesState> {
	const byHost = new Map<string, HostWorkspacesState>();
	hosts.forEach((host, index) => {
		const query = results[index];
		const reachable = host.isOnline && !query?.isError;
		byHost.set(host.machineId, {
			workspaces:
				query?.data
					?.filter((row) => row.hostId === host.machineId)
					.map((row) => ({ ...row, hostReachable: reachable })) ??
				NO_WORKSPACES,
			isReady: !host.isOnline || !!query?.isSuccess || !!query?.isError,
			failed: !!query?.isError && query.data === undefined,
		});
	});
	return byHost;
}

/**
 * An open workspace refreshes only the list of the host that serves it, and
 * only while its screen is not covered.
 */
export function ownWorkspaceRefetchInterval(
	workspaceId: string | null,
	polling: boolean,
) {
	return (query: { state: { data?: HostWorkspaceRow[] } }) =>
		polling && query.state.data?.some((row) => row.id === workspaceId)
			? WORKSPACES_REFETCH_INTERVAL_MS
			: false;
}
