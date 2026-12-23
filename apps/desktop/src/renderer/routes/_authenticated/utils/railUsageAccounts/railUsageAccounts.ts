import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { buildContentKey } from "renderer/routes/_authenticated/_dashboard/utils/buildContentKey";
import {
	type AgentAccount,
	routerAccountId,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import type { RailUsagePreferences } from "renderer/stores/settings";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { isModelScopedWindow } from "../isModelScopedWindow";

const MAX_RINGS_PER_ACCOUNT = 2;

export const MAX_SELECTED_ACCOUNTS = 16;
export const DEFAULT_PROVIDER_COUNT = 2;

export function hasCustomRailUsage({
	customized,
	hiddenProviders = [],
	selectedAccounts = {},
}: Partial<RailUsagePreferences>) {
	return (
		customized === true ||
		hiddenProviders.length > 0 ||
		Object.keys(selectedAccounts).length > 0
	);
}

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

function selectionId(account: UsageAccount) {
	const source =
		account.email && !routerAccountId(account)
			? JSON.stringify([account.accountKey, account.email.toLowerCase()])
			: account.accountKey;
	return buildContentKey(account.agent, account.quotaIdentity ?? source);
}

export function railUsageAccounts(
	accounts: readonly AgentAccount[],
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
		const id = selectionId(account);
		const login = account.login;
		const uniqueLogin =
			login &&
			!accounts.some((other) => other !== account && other.login === login);
		const ids = uniqueLogin ? [id, selectionId(login)] : [id];
		return { account, rings, ids };
	});
	const primary =
		choices.find(({ account }) => account.isDefault) ?? choices[0];
	return choices.map((choice) => {
		const saved = choice.ids.find((id) => selection?.includes(id));
		return {
			...choice,
			id: saved ?? choice.ids[0],
			selected: selection ? saved !== undefined : choice === primary,
		};
	});
}
