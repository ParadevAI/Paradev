import type { AppRouter } from "@superset/host-service";
import {
	type QueryClient,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import type { inferRouterOutputs } from "@trpc/server";
import { useCallback } from "react";
import {
	getHostServiceClientByUrl,
	hostServiceQueryRetry,
	hostServiceQueryRetryDelay,
} from "renderer/lib/host-service-client";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type RouterAccount =
	RouterOutputs["agentRouter"]["accounts"]["accounts"][number];
export type RouterPdevUsage = RouterOutputs["agentRouter"]["pdevUsage"];
type RouterOrganizationMembers =
	RouterOutputs["agentRouter"]["organizationMembers"];
export type RouterMember = RouterOrganizationMembers["members"][number];

const HOST_AGENT_ROUTER_QUERY_KEY = ["host-agent-router"] as const;
export const HOST_ROUTER_ACCOUNTS_QUERY_KEY = [
	...HOST_AGENT_ROUTER_QUERY_KEY,
	"accounts",
] as const;
const ACCOUNTS_REFETCH_MS = 60_000;
const PDEV_USAGE_REFETCH_MS = 60_000;

function accessDenied(error: unknown) {
	return (
		error instanceof TRPCClientError &&
		(error.data?.code === "UNAUTHORIZED" || error.data?.code === "FORBIDDEN")
	);
}

export async function forgetRemovedAccount(
	queryClient: QueryClient,
	hostUrl: string,
	id: string,
) {
	const queryKey = [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, hostUrl];
	await queryClient.cancelQueries({ queryKey });
	queryClient.setQueriesData<RouterOutputs["agentRouter"]["accounts"]>(
		{ queryKey },
		(previous) =>
			previous && {
				...previous,
				accounts: previous.accounts.filter((account) => account.id !== id),
				accountOrder: previous.accountOrder?.filter(
					(entry) => entry.key !== `router:${id}`,
				),
			},
	);
}

export function useHostRouterAccounts(hostUrl: string | null) {
	const queryClient = useQueryClient();
	const queryKey = [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, hostUrl];
	const query = useQuery({
		queryKey,
		enabled: !!hostUrl,
		queryFn: () => {
			if (!hostUrl) throw new Error("No host");
			return getHostServiceClientByUrl(hostUrl)
				.agentRouter.accounts.query()
				.catch(async (error: unknown) => {
					if (accessDenied(error)) {
						const snapshotKey = [...queryKey, "snapshot"];
						await queryClient.cancelQueries({ queryKey: snapshotKey });
						if (!queryClient.getQueryData(snapshotKey)) {
							void queryClient.refetchQueries({
								queryKey: snapshotKey,
								type: "active",
							});
						}
						queryClient.setQueriesData<
							RouterOutputs["agentRouter"]["accounts"]
						>(
							{ queryKey },
							(previous) => previous && { ...previous, accounts: [] },
						);
					}
					throw error;
				});
		},
		refetchInterval: ACCOUNTS_REFETCH_MS,
		retry: (count, error) => count < 1 && !accessDenied(error),
	});
	const invalidate = useCallback(
		() =>
			queryClient.invalidateQueries({ queryKey: HOST_AGENT_ROUTER_QUERY_KEY }),
		[queryClient],
	);
	const removeAccount = useCallback(
		async (id: string) => {
			if (!hostUrl) throw new Error("No host");
			await getHostServiceClientByUrl(hostUrl).agentRouter.remove.mutate({
				id,
			});
			await forgetRemovedAccount(queryClient, hostUrl, id);
		},
		[hostUrl, queryClient],
	);
	return { ...query, invalidate, removeAccount };
}

export function useHostAccountSnapshot(
	hostUrl: string | null,
	enabled: boolean,
) {
	return useQuery({
		queryKey: [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, hostUrl, "snapshot"],
		enabled: !!hostUrl && enabled,
		queryFn: () => {
			if (!hostUrl) throw new Error("No host");
			return getHostServiceClientByUrl(
				hostUrl,
			).agentRouter.accountSnapshot.query();
		},
		retry: hostServiceQueryRetry,
		retryDelay: hostServiceQueryRetryDelay,
	});
}

export function useHostPdevUsage(
	hostUrl: string | null,
	sessionId: string | null = null,
) {
	return useQuery({
		queryKey: [
			...HOST_AGENT_ROUTER_QUERY_KEY,
			"pdev-usage",
			hostUrl,
			sessionId,
		],
		enabled: !!hostUrl,
		queryFn: () => {
			if (!hostUrl) throw new Error("No host");
			return getHostServiceClientByUrl(hostUrl).agentRouter.pdevUsage.query({
				sessionId,
			});
		},
		refetchInterval: PDEV_USAGE_REFETCH_MS,
		staleTime: PDEV_USAGE_REFETCH_MS / 2,
		retry: 1,
	});
}

export function useHostRouterOrganizationMembers(
	hostUrl: string | null,
	days: number,
) {
	return useQuery({
		queryKey: [...HOST_AGENT_ROUTER_QUERY_KEY, "org-members", hostUrl, days],
		enabled: !!hostUrl,
		queryFn: () => {
			if (!hostUrl) throw new Error("No host");
			return getHostServiceClientByUrl(
				hostUrl,
			).agentRouter.organizationMembers.query({ days });
		},
		retry: 1,
	});
}
