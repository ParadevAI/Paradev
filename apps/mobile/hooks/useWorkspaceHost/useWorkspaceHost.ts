import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useEffectEvent, useMemo } from "react";
import {
	type CloudWorkspaceRow,
	useCloudWorkspaces,
	usePendingCloudCreatesStore,
} from "@/hooks/useCloudWorkspaces";
import {
	getHostWorkspacesQueryKey,
	type HostWorkspaceRow,
	ownWorkspaceRefetchInterval,
	shareEqualRows,
} from "@/hooks/useHostWorkspaces";
import { useIsScreenVisible } from "@/hooks/useIsScreenVisible";
import { type OrgHost, useOrgHosts } from "@/hooks/useOrgHosts";
import { type SandboxTarget, useSandboxAccess } from "@/hooks/useSandboxAccess";
import type { BillingRefusal } from "@/lib/errors";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";

import { cloudRowOf } from "./utils/cloudRowOf";
import { hostLookup } from "./utils/hostLookup";

const SANDBOX_REFETCH_INTERVAL_MS = 30_000;

/**
 * The row a sandbox serves for its own workspace, restated under the cloud
 * workspace's id: the sandbox reports the machine id of the container it
 * happens to run in, which addresses nothing from here.
 */
function sandboxWorkspacesQuery(target: SandboxTarget, organizationId: string) {
	return {
		queryKey: getHostWorkspacesQueryKey(target.workspaceId, organizationId),
		refetchInterval: SANDBOX_REFETCH_INTERVAL_MS,
		structuralSharing: shareEqualRows,
		retry: 1,
		networkMode: "always" as const,
		queryFn: async (): Promise<HostWorkspaceRow[]> => {
			const rows = await getHostServiceClientByUrl(
				target.url,
			).workspace.list.query();
			return rows.map((row) => ({ ...row, hostId: target.workspaceId }));
		},
	};
}

export interface WorkspaceHostResult {
	workspace: HostWorkspaceRow | null;
	host: OrgHost | null;
	/**
	 * The cloud row when the id names a cloud workspace — present from the
	 * moment it is created, long before a sandbox serves it. Null otherwise.
	 */
	cloud: CloudWorkspaceRow | null;
	/** Cloud only: the API could not address the sandbox and there is no host to try. Attempts continue. */
	sandboxUnreachable: boolean;
	/** Cloud only, on the screen that wakes it: not yet woken since it was opened. */
	sandboxWaking: boolean;
	sandboxRefusal: BillingRefusal | null;
	sandboxWakeFailed: boolean;
	retrySandbox: () => void;
	sandboxRetrying: boolean;
	/** True while no host has answered yet. */
	isResolving: boolean;
	/** A lookup failed, so a null `host` does not mean offline. */
	hostUnchecked: boolean;
}

/**
 * Locate a workspace's row (and owning host) by asking each online host.
 * Query keys match useHostWorkspaces, so navigating from the list resolves
 * straight from cache.
 *
 * A cloud workspace has no host row: its sandbox is its own host, keyed by
 * the workspace's id and addressed through a brokered token, so it is looked
 * up in the cloud list first and asked directly.
 */
export function useWorkspaceHost(
	workspaceId: string | null,
	{
		refresh = false,
		wake = false,
	}: {
		refresh?: boolean;
		/** Wakes the sandbox: only the workspace screen, so one query owns the wake. */
		wake?: boolean;
	} = {},
): WorkspaceHostResult {
	const { hosts, query: hostsQuery, presenceStatus } = useOrgHosts();
	const polling = useIsScreenVisible() && refresh;

	const { workspaces: cloudRows, isReady: cloudReady } = useCloudWorkspaces();
	const pending = usePendingCloudCreatesStore((state) =>
		workspaceId ? state.byId[workspaceId] : undefined,
	);
	const cloud = useMemo(
		() => cloudRowOf(cloudRows, workspaceId, pending),
		[cloudRows, workspaceId, pending],
	);
	const {
		target: sandbox,
		isError: sandboxUnreachable,
		isWaking: sandboxWaking,
		refusal: sandboxRefusal,
		wakeFailed: sandboxWakeFailed,
		retry: retrySandbox,
		retrying: sandboxRetrying,
	} = useSandboxAccess(cloud, { owner: wake });

	const targets = useMemo(
		() =>
			cloud
				? []
				: hosts
						.filter((host) => host.isOnline)
						.map((host) => ({
							host,
							hostUrl: hostServiceUrl(host.organizationId, host.machineId),
						})),
		[cloud, hosts],
	);

	const queryClient = useQueryClient();
	const refetchStaleOwnList = useEffectEvent(() => {
		for (const { host } of targets) {
			void queryClient.refetchQueries(
				{
					queryKey: getHostWorkspacesQueryKey(
						host.machineId,
						host.organizationId,
					),
					stale: true,
					predicate: (query) =>
						(query.state.data as HostWorkspaceRow[] | undefined)?.some(
							(row) => row.id === workspaceId,
						) ?? false,
				},
				{ cancelRefetch: false },
			);
		}
	});
	useEffect(() => {
		if (polling) refetchStaleOwnList();
	}, [polling]);

	const queries = useQueries({
		queries: [
			...(sandbox && cloud
				? [sandboxWorkspacesQuery(sandbox, cloud.organizationId)]
				: []),
			...targets.map(({ host, hostUrl }) => ({
				queryKey: getHostWorkspacesQueryKey(
					host.machineId,
					host.organizationId,
				),
				enabled: workspaceId !== null,
				staleTime: 30_000,
				structuralSharing: shareEqualRows,
				refetchInterval: ownWorkspaceRefetchInterval(workspaceId, polling),
				retry: 1,
				networkMode: "always" as const,
				queryFn: async (): Promise<HostWorkspaceRow[]> =>
					getHostServiceClientByUrl(hostUrl).workspace.list.query(),
			})),
		],
	});

	const served = sandbox && cloud ? queries[0] : undefined;
	const servedRow = served?.data?.find((row) => row.id === workspaceId) ?? null;
	const cloudName = cloud?.name ?? null;
	// The cloud row owns the name — it is what created, named and lists
	// the workspace; the sandbox's own row is scratch that a rename
	// never reaches. Live git state still comes from the sandbox.
	const cloudWorkspace = useMemo(
		() =>
			servedRow && cloudName !== null
				? { ...servedRow, name: cloudName }
				: null,
		[servedRow, cloudName],
	);
	const cloudOrganizationId = cloud?.organizationId ?? null;
	const cloudId = cloud?.id ?? null;
	const hasSandbox = sandbox !== null;
	const cloudHost = useMemo<OrgHost | null>(
		() =>
			hasSandbox && cloudOrganizationId !== null && cloudId !== null
				? {
						organizationId: cloudOrganizationId,
						machineId: cloudId,
						name: "Cloud",
						version: null,
						platform: null,
						installSource: null,
						allowCloudWorkspaces: false,
						icon: null,
						color: null,
						// A sandbox is reachable or it isn't; there is no offline
						// device behind it to report on.
						isOnline: true,
					}
				: null,
		[hasSandbox, cloudOrganizationId, cloudId],
	);
	const refetchServed = served?.refetch;
	const retryCloud = useCallback(() => {
		retrySandbox();
		void refetchServed?.();
	}, [retrySandbox, refetchServed]);

	if (cloud) {
		return {
			workspace: cloudWorkspace,
			host: cloudHost,
			cloud,
			sandboxUnreachable: cloudHost === null && sandboxUnreachable,
			sandboxWaking,
			sandboxRefusal,
			sandboxWakeFailed,
			retrySandbox: retryCloud,
			sandboxRetrying,
			isResolving: !cloudHost && isLiveCloudWorkspaceStatus(cloud.status),
			hostUnchecked: false,
		};
	}
	let workspace: HostWorkspaceRow | null = null;
	let host: OrgHost | null = null;
	targets.forEach(({ host: target }, index) => {
		if (workspace) return;
		const match = queries[index]?.data?.find((row) => row.id === workspaceId);
		if (match) {
			workspace = match;
			host = target;
		}
	});
	const { isResolving, hostUnchecked } = hostLookup({
		found: workspace !== null,
		listsPending:
			hostsQuery.isLoading ||
			!cloudReady ||
			queries.some((query) => query.isLoading),
		listsFailed:
			hostsQuery.isLoadingError || queries.some((query) => query.isError),
		presenceStatus,
	});
	return {
		workspace,
		host,
		cloud: null,
		sandboxUnreachable: false,
		sandboxWaking: false,
		sandboxRefusal: null,
		sandboxWakeFailed: false,
		retrySandbox,
		sandboxRetrying: false,
		isResolving,
		hostUnchecked,
	};
}
