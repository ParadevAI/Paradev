import type { HostAgentConfig } from "@superset/host-service/settings";
import type {
	UsageAccount,
	UsageQuotaWindow,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { isModelScopedWindow } from "../isModelScopedWindow";

const RAIL_AGENT_ORDER: UsageAccount["agent"][] = [
	"claude",
	"codex",
	"grok",
	"agy",
	"opencode",
];

const MAX_RAIL_USAGE_PROVIDERS = 2;
const MAX_CODEX_PROFILES = 2;
const MAX_RINGS_PER_ACCOUNT = 2;

type RailAgentConfig = Pick<
	HostAgentConfig,
	"presetId" | "label" | "env" | "iconId"
>;

export interface RailUsageEntry {
	account: UsageAccount;
	rings: UsageQuotaWindow[];
	profile?: { label: string; iconId?: string };
}

function ringWindows(windows: UsageQuotaWindow[]): UsageQuotaWindow[] {
	const accountWide = windows.filter(
		(window) =>
			Number.isFinite(window.usedPercent) && !isModelScopedWindow(window),
	);
	if (accountWide.length <= MAX_RINGS_PER_ACCOUNT) return accountWide;
	const tightest = new Set(
		[...accountWide]
			.sort((a, b) => b.usedPercent - a.usedPercent)
			.slice(0, MAX_RINGS_PER_ACCOUNT),
	);
	return accountWide.filter((window) => tightest.has(window));
}

function codexProfile(
	account: UsageAccount,
	configs: readonly RailAgentConfig[],
): RailUsageEntry["profile"] {
	// The ambient Codex home has a null selection but its auth path is still the account key.
	const home =
		account.selection ?? account.accountKey.replace(/[\\/]auth\.json$/, "");
	const config = configs.find(
		(candidate) =>
			candidate.presetId === "codex" && candidate.env.CODEX_HOME === home,
	);
	return {
		label: config?.label ?? account.sourceLabel,
		iconId: config?.iconId ?? undefined,
	};
}

export function selectRailUsage(
	accounts: readonly UsageAccount[],
	configs: readonly RailAgentConfig[] = [],
): RailUsageEntry[] {
	return RAIL_AGENT_ORDER.map((agent) => {
		const readable = accounts.flatMap((account) => {
			if (
				account.agent !== agent ||
				account.credentialKind !== "subscription" ||
				account.status !== "ok"
			) {
				return [];
			}
			const rings = ringWindows(account.windows);
			return rings.length ? [{ account, rings }] : [];
		});
		const defaultEntry = readable.find(({ account }) => account.isDefault);
		const ordered = defaultEntry
			? [defaultEntry, ...readable.filter((entry) => entry !== defaultEntry)]
			: readable;
		if (agent !== "codex") return ordered.slice(0, 1);
		return ordered.slice(0, MAX_CODEX_PROFILES).map((entry) => ({
			...entry,
			profile: codexProfile(entry.account, configs),
		}));
	})
		.filter((entries) => entries.length > 0)
		.slice(0, MAX_RAIL_USAGE_PROVIDERS)
		.flat();
}
