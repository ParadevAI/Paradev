import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { agentAccountName } from "renderer/routes/_authenticated/utils/agentAccounts";
import {
	DEFAULT_PROVIDER_COUNT,
	hasCustomRailUsage,
	railUsageAccounts,
	ringWindows,
} from "renderer/routes/_authenticated/utils/railUsageAccounts";
import type { RailUsagePreferences } from "renderer/stores/settings";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { QUOTA_AGENT_ORDER } from "renderer/utils/usage/quotaAgentLabels";

export interface RailUsageEntry {
	account: UsageAccount | PdevUsageAccount;
	name: string | null;
	rings: UsageQuotaWindow[];
}

export function selectRailUsage(
	accounts: readonly UsageAccount[],
	pdev: PdevUsageAccount | null = null,
	preferences: Partial<RailUsagePreferences> = {},
): RailUsageEntry[] {
	const { hiddenProviders = [], selectedAccounts = {} } = preferences;
	const entries: RailUsageEntry[] = [];
	for (const agent of QUOTA_AGENT_ORDER) {
		if (hiddenProviders.includes(agent)) continue;
		const choices = railUsageAccounts(accounts, agent, selectedAccounts[agent]);
		for (const { account, selected, rings } of choices) {
			if (!selected) continue;
			entries.push({
				account,
				rings,
				name:
					agentAccountName(account) ??
					(choices.length > 1 ? account.sourceLabel : null),
			});
		}
	}
	const pdevRings =
		pdev && !hiddenProviders.includes("pdev") ? ringWindows(pdev) : [];
	if (pdev && pdevRings.length > 0)
		entries.push({ account: pdev, name: null, rings: pdevRings });
	return hasCustomRailUsage(preferences)
		? entries
		: entries.slice(0, DEFAULT_PROVIDER_COUNT);
}
