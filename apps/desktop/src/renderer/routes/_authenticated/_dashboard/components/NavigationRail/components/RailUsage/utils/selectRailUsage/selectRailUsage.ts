import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { agentAccountName } from "renderer/routes/_authenticated/utils/agentAccounts";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { QUOTA_AGENT_ORDER } from "renderer/utils/usage/quotaAgentLabels";
import { isModelScopedWindow } from "../isModelScopedWindow";

const MAX_RINGS_PER_ACCOUNT = 2;

export interface RailUsageEntry {
	account: UsageAccount | PdevUsageAccount;
	name: string | null;
	rings: UsageQuotaWindow[];
}

function ringWindows(windows: UsageQuotaWindow[]): UsageQuotaWindow[] {
	const accountWide = windows.filter(
		(window) =>
			Number.isFinite(window.usedPercent) && !isModelScopedWindow(window),
	);
	const tightest = new Set(
		[...accountWide]
			.sort((a, b) => b.usedPercent - a.usedPercent)
			.slice(0, MAX_RINGS_PER_ACCOUNT),
	);
	return accountWide
		.filter((window) => tightest.has(window))
		.map((window) => ({
			...window,
			usedPercent: Math.min(100, Math.max(0, window.usedPercent)),
		}));
}

export function selectRailUsage(
	accounts: ReadonlyArray<UsageAccount>,
	pdev: PdevUsageAccount | null = null,
	hiddenProviders: readonly UsageAccount["agent"][] = [],
): RailUsageEntry[] {
	const entries: RailUsageEntry[] = QUOTA_AGENT_ORDER.flatMap((agent) => {
		if (hiddenProviders.includes(agent)) return [];
		const readable = accounts.filter(
			(account) =>
				account.agent === agent &&
				account.credentialKind === "subscription" &&
				account.status === "ok",
		);
		const account =
			readable.find((candidate) => candidate.isDefault) ?? readable[0];
		if (!account) return [];
		const rings = ringWindows(account.windows);
		return rings.length > 0
			? [{ account, name: agentAccountName(account), rings }]
			: [];
	});
	const pdevRings = pdev ? ringWindows(pdev.windows) : [];
	if (pdev && pdevRings.length > 0)
		entries.push({ account: pdev, name: null, rings: pdevRings });
	return entries;
}
