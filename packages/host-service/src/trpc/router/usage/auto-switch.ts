/**
 * Auto-switch: when the default account of a provider runs out of quota, make
 * the same provider's account with the most headroom the default. It moves
 * only the pointer that "Make default" moves (see default-account.ts), so the
 * CLIs keep owning every login and a running agent keeps its account until it
 * is relaunched.
 */

import type { HostDb } from "../../../db/index.ts";
import { hostSettings } from "../../../db/schema.ts";
import type { UsageAccount, UsageQuotaWindow } from "./types.ts";

export type AutoSwitchAgent = "claude" | "codex";

export const AUTO_SWITCH_AGENTS: readonly AutoSwitchAgent[] = [
	"claude",
	"codex",
];

export interface AccountAutoSwitchSettings {
	claude: boolean;
	codex: boolean;
	/** A window at or above this used percentage counts as out of quota. */
	thresholdPercent: number;
}

export const DEFAULT_AUTO_SWITCH_SETTINGS: AccountAutoSwitchSettings = {
	claude: false,
	codex: false,
	thresholdPercent: 95,
};

export const AUTO_SWITCH_THRESHOLDS = [80, 90, 95, 98] as const;

/**
 * Account-wide windows only. A model-scoped weekly limit (e.g. "Weekly ·
 * Sonnet") blocks one model, not the account, so it must not move the user
 * off an account they can still work on.
 */
const ACCOUNT_WIDE_WINDOWS: Record<AutoSwitchAgent, ReadonlySet<string>> = {
	claude: new Set(["five_hour", "seven_day"]),
	codex: new Set(["primary", "secondary"]),
};

const WEEKLY_WINDOW: Record<AutoSwitchAgent, string> = {
	claude: "seven_day",
	codex: "secondary",
};

function liveWindows(
	account: UsageAccount,
	agent: AutoSwitchAgent,
	now: Date,
): UsageQuotaWindow[] {
	return account.windows.filter(
		(window) =>
			ACCOUNT_WIDE_WINDOWS[agent].has(window.id) &&
			// A window whose reset time has passed is stale data, not a limit.
			(window.resetsAt === null || window.resetsAt.getTime() > now.getTime()),
	);
}

export function isOutOfQuota(
	account: UsageAccount,
	agent: AutoSwitchAgent,
	thresholdPercent: number,
	now: Date,
): boolean {
	return liveWindows(account, agent, now).some(
		(window) => window.usedPercent >= thresholdPercent,
	);
}

/** Only subscription logins with readable quota can be judged and rotated onto. */
function isRotatable(account: UsageAccount): boolean {
	return account.credentialKind === "subscription" && account.status === "ok";
}

function headroomRank(
	account: UsageAccount,
	agent: AutoSwitchAgent,
	now: Date,
): readonly [number, number] {
	const windows = liveWindows(account, agent, now);
	const used = windows.reduce(
		(max, window) => Math.max(max, window.usedPercent),
		0,
	);
	const weekly = windows.find((window) => window.id === WEEKLY_WINDOW[agent]);
	// Coarse buckets so a near tie is broken by the weekly reset: quota left in
	// a window that resets soon is lost if it isn't used first.
	return [
		Math.floor(used / 25),
		weekly?.resetsAt?.getTime() ?? Number.POSITIVE_INFINITY,
	];
}

export interface AutoSwitchDecision {
	agent: AutoSwitchAgent;
	from: string | null;
	to: string | null;
	fromEmail: string | null;
	toEmail: string | null;
}

/**
 * The account to switch to, or null to stay. Stays when the default still has
 * quota, when its quota can't be read (an expired token is not an empty
 * account), or when no other account of the provider has headroom.
 */
export function pickAutoSwitchTarget({
	accounts,
	agent,
	currentSelection,
	thresholdPercent,
	now,
}: {
	accounts: readonly UsageAccount[];
	agent: AutoSwitchAgent;
	currentSelection: string | null;
	thresholdPercent: number;
	now: Date;
}): AutoSwitchDecision | null {
	const own = accounts.filter((account) => account.agent === agent);
	const current = own.find((account) => account.selection === currentSelection);
	if (!current || !isRotatable(current)) return null;
	if (!isOutOfQuota(current, agent, thresholdPercent, now)) return null;

	const candidates = own
		.map((account, order) => ({ account, order }))
		.filter(
			({ account }) =>
				account !== current &&
				// Two profiles signed into one account share its quota.
				(account.quotaIdentity == null ||
					account.quotaIdentity !== current.quotaIdentity) &&
				isRotatable(account) &&
				!isOutOfQuota(account, agent, thresholdPercent, now),
		)
		.sort((a, b) => {
			const [aUsed, aReset] = headroomRank(a.account, agent, now);
			const [bUsed, bReset] = headroomRank(b.account, agent, now);
			return aUsed - bUsed || aReset - bReset || a.order - b.order;
		});
	const target = candidates[0]?.account;
	if (!target) return null;
	return {
		agent,
		from: current.selection,
		to: target.selection,
		fromEmail: current.email,
		toEmail: target.email,
	};
}

function normalizeSettings(value: unknown): AccountAutoSwitchSettings {
	if (typeof value !== "object" || value === null) {
		return { ...DEFAULT_AUTO_SWITCH_SETTINGS };
	}
	const record = value as Partial<AccountAutoSwitchSettings>;
	const threshold = Number(record.thresholdPercent);
	return {
		claude: record.claude === true,
		codex: record.codex === true,
		thresholdPercent:
			Number.isFinite(threshold) && threshold >= 50 && threshold <= 100
				? Math.round(threshold)
				: DEFAULT_AUTO_SWITCH_SETTINGS.thresholdPercent,
	};
}

export function getAutoSwitchSettings(db: HostDb): AccountAutoSwitchSettings {
	const row = db.select().from(hostSettings).get();
	return normalizeSettings(row?.accountAutoSwitch ?? null);
}

export function setAutoSwitchSettings(
	db: HostDb,
	settings: AccountAutoSwitchSettings,
): AccountAutoSwitchSettings {
	const next = normalizeSettings(settings);
	db.insert(hostSettings)
		.values({ id: 1, accountAutoSwitch: next })
		.onConflictDoUpdate({
			target: hostSettings.id,
			set: { accountAutoSwitch: next },
		})
		.run();
	return next;
}

export interface AutoSwitchEvent extends AutoSwitchDecision {
	at: Date;
}

/** How often the host checks whether a default account ran out of quota. */
export const ACCOUNT_AUTO_SWITCH_INTERVAL_MS = 2 * 60 * 1000;

/** Minimum time between two automatic switches of one provider. */
export const AUTO_SWITCH_COOLDOWN_MS = 5 * 60 * 1000;

export interface AutoSwitchRunner {
	run: () => Promise<AutoSwitchEvent[]>;
	lastEvent: () => AutoSwitchEvent | null;
}

/**
 * Builds the periodic check. Dependencies are injected so the host wires the
 * real quota cache and default-account writer, and tests drive it directly.
 */
export function createAutoSwitchRunner(deps: {
	getSettings: () => AccountAutoSwitchSettings;
	getAccounts: () => Promise<UsageAccount[]>;
	getDefaultSelection: (agent: AutoSwitchAgent) => string | null;
	applySwitch: (decision: AutoSwitchDecision) => Promise<void>;
	now?: () => Date;
	log?: (message: string) => void;
}): AutoSwitchRunner {
	const lastSwitchAt = new Map<AutoSwitchAgent, number>();
	let last: AutoSwitchEvent | null = null;
	const now = deps.now ?? (() => new Date());
	const log = deps.log ?? ((message: string) => console.log(message));

	return {
		lastEvent: () => last,
		run: async () => {
			const settings = deps.getSettings();
			const enabled = AUTO_SWITCH_AGENTS.filter((agent) => settings[agent]);
			if (enabled.length === 0) return [];
			const accounts = await deps.getAccounts();
			const events: AutoSwitchEvent[] = [];
			for (const agent of enabled) {
				const at = now();
				const previous = lastSwitchAt.get(agent);
				if (
					previous !== undefined &&
					at.getTime() - previous < AUTO_SWITCH_COOLDOWN_MS
				) {
					continue;
				}
				const decision = pickAutoSwitchTarget({
					accounts,
					agent,
					currentSelection: deps.getDefaultSelection(agent),
					thresholdPercent: settings.thresholdPercent,
					now: at,
				});
				if (!decision) continue;
				await deps.applySwitch(decision);
				lastSwitchAt.set(agent, at.getTime());
				const event = { ...decision, at };
				last = event;
				events.push(event);
				log(
					`[host-service] auto-switched ${agent} account: ${decision.fromEmail ?? decision.from ?? "system default"} -> ${decision.toEmail ?? decision.to ?? "system default"} (quota at or above ${settings.thresholdPercent}%)`,
				);
			}
			return events;
		},
	};
}
