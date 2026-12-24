import { useState } from "react";
import {
	useHostAccountSnapshot,
	useHostRouterAccounts,
} from "renderer/hooks/host-service/useHostAgentRouter";
import { useHostUsageQuota } from "renderer/hooks/host-service/useHostUsageQuota";
import {
	type AccountAgent,
	isManagedAgent,
	visibleQuotaAgents,
} from "renderer/routes/_authenticated/components/AgentAccounts/utils/visibleQuotaAgents";
import {
	dedupeLocalAccounts,
	inAccountOrder,
	listAgentAccounts,
} from "renderer/routes/_authenticated/utils/agentAccounts";

/** The agent accounts of one host: every screen that shows or picks an account reads them here. */
export function useAgentAccounts(hostUrl: string | null) {
	const quotaQuery = useHostUsageQuota(hostUrl);
	const live = useHostRouterAccounts(hostUrl);
	const snapshot = useHostAccountSnapshot(hostUrl, !live.data);
	const routerQuery = { ...live, data: live.data ?? snapshot.data };
	const [isRefreshing, setIsRefreshing] = useState(false);

	const routerAccounts = routerQuery.data?.accounts ?? [];
	const localAccounts = dedupeLocalAccounts(quotaQuery.data ?? []);
	const order = routerQuery.data?.accountOrder ?? [];
	const accountsFor = (agent: AccountAgent) =>
		listAgentAccounts({
			agent,
			routerAccounts,
			localAccounts: isManagedAgent(agent)
				? localAccounts.filter((account) => account.agent === agent)
				: [],
			localDefault:
				routerQuery.data?.localDefaultAgents?.includes(agent) ?? false,
			order,
		});
	const accounts = visibleQuotaAgents(localAccounts).flatMap((agent) =>
		isManagedAgent(agent)
			? accountsFor(agent)
			: localAccounts.filter((account) => account.agent === agent),
	);

	const orderedAccounts = inAccountOrder(
		(["claude", "codex", "agy"] as const).flatMap(accountsFor),
		order,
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
		orderedAccounts,
		accountsFor,
		refresh,
		isRefreshing,
	};
}
