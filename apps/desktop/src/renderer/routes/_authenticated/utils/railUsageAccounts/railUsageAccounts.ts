import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import type { AgentAccount } from "renderer/routes/_authenticated/utils/agentAccounts";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { isModelScopedWindow } from "../isModelScopedWindow";

const MAX_RINGS_PER_ACCOUNT = 2;

export const DEFAULT_PROVIDER_COUNT = 2;

export function ringWindows(
	account: UsageAccount | PdevUsageAccount,
): UsageQuotaWindow[] {
	const accountWide = account.windows.filter(
		(window) =>
			Number.isFinite(window.usedPercent) &&
			!isModelScopedWindow(window) &&
			(account.agent !== "agy" || window.id.startsWith("gemini-")),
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

export function railUsageAccounts(
	accounts: readonly AgentAccount[],
	agent: UsageAccount["agent"],
) {
	const choices = accounts.flatMap((account) => {
		if (
			account.agent !== agent ||
			account.credentialKind !== "subscription" ||
			account.status !== "ok"
		)
			return [];
		const rings = ringWindows(account);
		return rings.length ? [{ account, rings }] : [];
	});
	const primary =
		choices.find(({ account }) => account.isDefault) ?? choices[0];
	return choices.map((choice) => ({
		...choice,
		selected: choice === primary,
	}));
}
