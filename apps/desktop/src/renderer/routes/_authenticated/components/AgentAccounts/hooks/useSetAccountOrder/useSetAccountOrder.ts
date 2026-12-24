import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HOST_ROUTER_ACCOUNTS_QUERY_KEY } from "renderer/hooks/host-service/useHostAgentRouter";
import { HOST_USAGE_QUOTA_QUERY_KEY } from "renderer/hooks/host-service/useHostUsageQuota";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import {
	type AccountOrderEntry,
	type AgentAccount,
	accountOrderEntry,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import type { ManagedAgent } from "../../utils/visibleQuotaAgents";
import {
	type OfferRestart,
	runningAgentsQuery,
} from "../useRestartRunningAgents";
import { reorderedAgents } from "./utils/reorderedAgents";

/** Saves the order new launches try accounts in. Takes every account, in the new order. Settles when the saved order is loaded again. */
export function useSetAccountOrder(
	hostUrl: string | null,
	offerRestart?: OfferRestart,
) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const { orderedAccounts, routerQuery, quotaQuery } =
		useAgentAccounts(hostUrl);
	const mutation = useMutation({
		mutationFn: async ({
			order,
			reordered,
		}: {
			order: AccountOrderEntry[];
			reordered: ManagedAgent[];
		}) => {
			if (!hostUrl) throw new Error("No host connection.");
			const { applied } = await getHostServiceClientByUrl(
				hostUrl,
			).usage.setAccountOrder.mutate({ order });
			const running = await queryClient
				.fetchQuery({ ...runningAgentsQuery(hostUrl), staleTime: 0 })
				.catch(() => null);
			const agents = reordered.filter((agent) => running?.[agent]);
			return {
				// A host older than this field does not send it.
				applied: applied !== false,
				agents,
				runningCount: agents.reduce(
					(sum, agent) => sum + (running?.[agent] ?? 0),
					0,
				),
			};
		},
		onSuccess: ({ applied, agents, runningCount }) => {
			if (!applied) return;
			toast.success(
				t({ message: "New agents use your accounts in this order." }),
				{
					description: t({
						message: "Relaunch running agents to switch them.",
					}),
					...offerRestart?.(agents, runningCount),
				},
			);
		},
		onError: (error) => toast.error(errorMessage(error)),
		onSettled: () =>
			Promise.all([
				queryClient.invalidateQueries({
					queryKey: [...HOST_ROUTER_ACCOUNTS_QUERY_KEY, hostUrl],
				}),
				queryClient.invalidateQueries({
					queryKey: [...HOST_USAGE_QUOTA_QUERY_KEY, hostUrl],
				}),
			]),
	});
	const setOrder = (accounts: readonly AgentAccount[]) => {
		const order = accounts.flatMap(accountOrderEntry);
		return mutation.mutateAsync({
			order,
			reordered: reorderedAgents(
				orderedAccounts.flatMap(accountOrderEntry),
				order,
			),
		});
	};
	return {
		setOrder:
			routerQuery.isSuccess && quotaQuery.isSuccess ? setOrder : undefined,
		isPending: mutation.isPending,
	};
}
