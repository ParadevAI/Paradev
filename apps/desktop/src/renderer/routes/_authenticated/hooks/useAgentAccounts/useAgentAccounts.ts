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
	type AgentAccount,
	dedupeLocalAccounts,
	inAccountOrder,
	listAgentAccounts,
} from "renderer/routes/_authenticated/utils/agentAccounts";

/** The agent accounts of one host: every screen that shows or picks an account reads them here. */
export function useAgentAccounts(hostUrl: string | null) {
	const quotaQuery = useHostUsageQuota(hostUrl);
	const routerQuery = useHostRouterAccounts(hostUrl);
	const snapshot = useHostAccountSnapshot(hostUrl, !routerQuery.data);
	const display = routerQuery.data ?? snapshot.data;
	const [isRefreshing, setIsRefreshing] = useState(false);

	const localAccounts = dedupeLocalAccounts(quotaQuery.data ?? []);
	const order = display?.accountOrder ?? [];
	const rowsFor = (agent: AccountAgent, source: typeof display) =>
		listAgentAccounts({
			agent,
			routerAccounts: source?.accounts ?? [],
			localAccounts: isManagedAgent(agent)
				? localAccounts.filter((account) => account.agent === agent)
				: [],
			localDefault: source?.localDefaultAgents?.includes(agent) ?? false,
			order,
		});
	const displayAccountsFor = (agent: AccountAgent) => rowsFor(agent, display);
	const accounts = visibleQuotaAgents(localAccounts).flatMap((agent) =>
		isManagedAgent(agent)
			? displayAccountsFor(agent)
			: localAccounts.filter((account) => account.agent === agent),
	);

	const ordered = inAccountOrder(
		(["claude", "codex", "agy"] as const).flatMap(displayAccountsFor),
		order,
	);

	const settingsRow = (account: AgentAccount) =>
		routerQuery.isSuccess ? account : (account.login ?? account);
	const orderedAccountKey = (key?: string) => {
		if (!key) return key;
		const row = ordered.find(
			(account) =>
				account.accountKey === key || account.login?.accountKey === key,
		);
		return row ? settingsRow(row).accountKey : key;
	};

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
		isLoading:
			quotaQuery.isLoading || routerQuery.isLoading || snapshot.isLoading,
		isBusy: quotaQuery.isFetching || routerQuery.isFetching || isRefreshing,
		loadFailed: routerQuery.isError || quotaQuery.isError,
		localAccounts,
		accounts,
		orderedAccounts: ordered.map(settingsRow),
		orderedAccountKey,
		accountsFor: (agent: AccountAgent) =>
			rowsFor(agent, routerQuery.isSuccess ? routerQuery.data : undefined),
		refresh,
		isRefreshing,
	};
}
