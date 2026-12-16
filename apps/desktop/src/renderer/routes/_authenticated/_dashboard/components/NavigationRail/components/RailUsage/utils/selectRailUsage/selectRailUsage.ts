import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { agentAccountName } from "renderer/routes/_authenticated/utils/agentAccounts";
import {
	DEFAULT_PROVIDER_COUNT,
	railUsageAccounts,
	ringWindows,
} from "renderer/routes/_authenticated/utils/railUsageAccounts";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { QUOTA_AGENT_ORDER } from "renderer/utils/usage/quotaAgentLabels";

export interface RailUsageEntry {
	account: UsageAccount | PdevUsageAccount;
	name: string | null;
	rings: UsageQuotaWindow[];
	others: { account: UsageAccount; name: string }[];
}

export function selectRailUsage(
	accounts: readonly UsageAccount[],
	pdev: PdevUsageAccount | null = null,
): RailUsageEntry[] {
	const entries: RailUsageEntry[] = [];
	for (const agent of QUOTA_AGENT_ORDER) {
		const choices = railUsageAccounts(accounts, agent);
		const shown = choices.find(({ selected }) => selected);
		if (!shown) continue;
		entries.push({
			account: shown.account,
			rings: shown.rings,
			name:
				agentAccountName(shown.account) ??
				(choices.length > 1 ? shown.account.sourceLabel : null),
			others: choices
				.filter((choice) => choice !== shown)
				.map(({ account }) => ({
					account,
					name: agentAccountName(account) ?? account.sourceLabel,
				})),
		});
	}
	const pdevRings = pdev ? ringWindows(pdev) : [];
	if (pdev && pdevRings.length > 0)
		entries.push({ account: pdev, name: null, rings: pdevRings, others: [] });
	return entries.slice(0, DEFAULT_PROVIDER_COUNT);
}
