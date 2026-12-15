import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HOST_ROUTER_ACCOUNTS_QUERY_KEY } from "renderer/hooks/host-service/useHostAgentRouter";
import { HOST_USAGE_QUOTA_QUERY_KEY } from "renderer/hooks/host-service/useHostUsageQuota";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import {
	type AccountOrderEntry,
	type AgentAccount,
	accountOrderEntry,
} from "renderer/routes/_authenticated/utils/agentAccounts";

/** Saves the order new launches try accounts in. Takes every account, in the new order. Settles when the saved order is loaded again. */
export function useSetAccountOrder(hostUrl: string | null) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: async (order: AccountOrderEntry[]) => {
			if (!hostUrl) throw new Error("No host connection.");
			return getHostServiceClientByUrl(hostUrl).usage.setAccountOrder.mutate({
				order,
			});
		},
		onSuccess: () =>
			toast.success(
				t({ message: "New agents use your accounts in this order." }),
				{
					description: t({
						message: "Relaunch running agents to switch them.",
					}),
				},
			),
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
	return {
		setOrder: (accounts: readonly AgentAccount[]) =>
			mutation.mutateAsync(accounts.flatMap(accountOrderEntry)),
		isPending: mutation.isPending,
	};
}
