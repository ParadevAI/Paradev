import type { AppRouter } from "@superset/host-service";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useCallback } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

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

export function useHostRouterAccounts(hostUrl: string | null) {
	const queryClient = useQueryClient();
	const queryKey = [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, hostUrl];
	const query = useQuery({
		queryKey,
		enabled: !!hostUrl,
		queryFn: () => {
			if (!hostUrl) throw new Error("No host");
			return getHostServiceClientByUrl(hostUrl).agentRouter.accounts.query();
		},
		refetchInterval: ACCOUNTS_REFETCH_MS,
		retry: 1,
	});
	const invalidate = useCallback(
		() =>
			queryClient.invalidateQueries({ queryKey: HOST_AGENT_ROUTER_QUERY_KEY }),
		[queryClient],
	);
	return { ...query, invalidate };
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
		// Older hosts only have the live accounts query.
		retry: false,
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
