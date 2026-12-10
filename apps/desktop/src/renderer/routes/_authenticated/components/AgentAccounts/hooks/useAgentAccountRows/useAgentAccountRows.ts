import { useState } from "react";
import { useHostRouterAccounts } from "renderer/hooks/host-service/useHostAgentRouter";
import { useHostUsageQuota } from "renderer/hooks/host-service/useHostUsageQuota";
import { dedupeUsageAccounts } from "../../utils/dedupeUsageAccounts";
import { mergeRouterAccounts } from "../../utils/routerUsageAccounts";
import {
	type AccountAgent,
	isManagedAgent,
	visibleQuotaAgents,
} from "../../utils/visibleQuotaAgents";

export function useAgentAccountRows(hostUrl: string | null) {
	const quotaQuery = useHostUsageQuota(hostUrl);
	const routerQuery = useHostRouterAccounts(hostUrl);
	const [isRefreshing, setIsRefreshing] = useState(false);

	const localAccounts = dedupeUsageAccounts(quotaQuery.data ?? []);
	const accountsFor = (agent: AccountAgent) =>
		mergeRouterAccounts(
			agent,
			routerQuery.data?.accounts ?? [],
			isManagedAgent(agent)
				? localAccounts.filter((account) => account.agent === agent)
				: [],
			routerQuery.data?.localDefaultAgents?.includes(agent) ?? false,
		);
	const accounts = visibleQuotaAgents(localAccounts).flatMap((agent) =>
		isManagedAgent(agent)
			? accountsFor(agent)
			: localAccounts.filter((account) => account.agent === agent),
	);

	const refresh = () => {
		setIsRefreshing(true);
		// A failed refresh keeps the last good data; the next poll retries.
		void Promise.allSettled([
			quotaQuery.refresh(),
			routerQuery.invalidate(),
		]).finally(() => setIsRefreshing(false));
	};

	return {
		quotaQuery,
		routerQuery,
		localAccounts,
		accounts,
		accountsFor,
		refresh,
		isRefreshing,
	};
}
