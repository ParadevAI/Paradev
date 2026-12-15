import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { agentAccountName } from "renderer/routes/_authenticated/utils/agentAccounts";
import type { PdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { isModelScopedWindow } from "../isModelScopedWindow";

const RAIL_AGENT_ORDER: UsageAccount["agent"][] = [
	"claude",
	"codex",
	"grok",
	"agy",
	"opencode",
];

export const MAX_RAIL_USAGE_ACCOUNTS = 2;
const MAX_RINGS_PER_ACCOUNT = 2;

export interface RailUsageEntry {
	account: UsageAccount | PdevUsageAccount;
	name: string | null;
	rings: UsageQuotaWindow[];
	others: { account: UsageAccount; name: string }[];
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
): RailUsageEntry[] {
	const entries: RailUsageEntry[] = RAIL_AGENT_ORDER.flatMap((agent) => {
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
		if (rings.length === 0) return [];
		const others = readable
			.filter((other) => other !== account && other.windows.length > 0)
			.map((other) => ({
				account: other,
				name: agentAccountName(other) ?? other.sourceLabel,
			}));
		return [{ account, name: agentAccountName(account), rings, others }];
	}).slice(0, MAX_RAIL_USAGE_ACCOUNTS);
	const pdevRings = pdev ? ringWindows(pdev.windows) : [];
	if (pdev && pdevRings.length > 0)
		entries.push({ account: pdev, name: null, rings: pdevRings, others: [] });
	return entries;
}
