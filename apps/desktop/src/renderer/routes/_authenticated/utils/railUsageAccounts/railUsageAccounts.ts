import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { buildContentKey } from "renderer/routes/_authenticated/_dashboard/utils/buildContentKey";
import { routerAccountId } from "renderer/routes/_authenticated/utils/agentAccounts";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { isModelScopedWindow } from "../isModelScopedWindow";

const MAX_RINGS_PER_ACCOUNT = 2;

export const MAX_SELECTED_ACCOUNTS = 16;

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
	accounts: readonly UsageAccount[],
	agent: UsageAccount["agent"],
	selection?: readonly string[],
) {
	const choices = accounts.flatMap((account) => {
		if (
			account.agent !== agent ||
			account.credentialKind !== "subscription" ||
			account.status !== "ok"
		)
			return [];
		const rings = ringWindows(account);
		if (!rings.length) return [];
		const source =
			account.email && !routerAccountId(account)
				? JSON.stringify([account.accountKey, account.email.toLowerCase()])
				: account.accountKey;
		const id = buildContentKey(agent, account.quotaIdentity ?? source);
		return [{ account, rings, id }];
	});
	const primary =
		choices.find(({ account }) => account.isDefault) ?? choices[0];
	return choices.map((choice) => ({
		...choice,
		selected: selection ? selection.includes(choice.id) : choice === primary,
	}));
}
