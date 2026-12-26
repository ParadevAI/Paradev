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
	others: { account: UsageAccount; name: string }[];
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
		const others = choices
			.filter(({ selected }) => !selected)
			.map(({ account }) => ({
				account,
				name: agentAccountName(account) ?? account.sourceLabel,
			}));
		const shown = choices.filter(({ selected }) => selected);
		for (const [index, { account, rings }] of shown.entries()) {
			entries.push({
				account,
				rings,
				name:
					agentAccountName(account) ??
					(choices.length > 1 ? account.sourceLabel : null),
				others: index === 0 ? others : [],
			});
		}
	}
	const pdevRings =
		pdev && !hiddenProviders.includes("pdev") ? ringWindows(pdev) : [];
	if (pdev && pdevRings.length > 0)
		entries.push({ account: pdev, name: null, rings: pdevRings, others: [] });
	return hasCustomRailUsage(preferences)
		? entries
		: entries.slice(0, DEFAULT_PROVIDER_COUNT);
}
