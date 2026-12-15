import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { agentAccountName } from "renderer/routes/_authenticated/utils/agentAccounts";
import {
	railUsageAccounts,
	ringWindows,
} from "renderer/routes/_authenticated/utils/railUsageAccounts";
import type { RailUsagePreferences } from "renderer/stores/settings";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { QUOTA_AGENT_ORDER } from "renderer/utils/usage/quotaAgentLabels";

export interface RailUsageEntry {
	account: UsageAccount | PdevUsageAccount;
	name: string | null;
	accountNumber?: number;
	rings: UsageQuotaWindow[];
}

export function selectRailUsage(
	accounts: readonly UsageAccount[],
	pdev: PdevUsageAccount | null = null,
	{
		hiddenProviders = [],
		selectedAccounts = {},
	}: Partial<RailUsagePreferences> = {},
): RailUsageEntry[] {
	const entries: RailUsageEntry[] = [];
	for (const agent of QUOTA_AGENT_ORDER) {
		if (hiddenProviders.includes(agent)) continue;
		const choices = railUsageAccounts(accounts, agent, selectedAccounts[agent]);
		for (const [index, { account, selected, rings }] of choices.entries()) {
			if (!selected) continue;
			entries.push({
				account,
				rings,
				name:
					agentAccountName(account) ??
					(choices.length > 1 ? account.sourceLabel : null),
				accountNumber: choices.length > 1 ? index + 1 : undefined,
			});
		}
	}
	const pdevRings =
		pdev && !hiddenProviders.includes("pdev") ? ringWindows(pdev) : [];
	if (pdev && pdevRings.length > 0)
		entries.push({ account: pdev, name: null, rings: pdevRings });
	return entries;
}
