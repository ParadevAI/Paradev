import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { sessionAgentAccount } from "renderer/routes/_authenticated/utils/agentAccounts";

interface Identity {
	source?: "environment" | "profile";
	email?: string;
	agent: "claude" | "codex";
	selection: string | null;
	credentialKind: "subscription" | "api_key";
}
export function getAccountUsageState({
	supported,
	identity,
	routed,
	accounts,
	logins,
	loading,
	failed,
	now,
}: {
	supported: boolean;
	identity: Identity | null | undefined;
	/** The router account the agent runs on. The login the host captured does not apply then. */
	routed?: UsageAccount;
	accounts: UsageAccount[];
	/** The local logins before dedupe. */
	logins: readonly UsageAccount[];
	loading: boolean;
	failed: boolean;
	now: number;
}) {
	const readableLogins = logins.filter((login) => login.status === "ok");
	const account =
		routed ??
		(identity && identity.source !== "environment"
			? (sessionAgentAccount(readableLogins, identity) ??
				sessionAgentAccount(accounts, identity, logins))
			: undefined);
	const credentialKind = routed?.credentialKind ?? identity?.credentialKind;
	const windows =
		account?.windows.filter(
			(w) => Number.isFinite(w.usedPercent) && w.usedPercent >= 0,
		) ?? [];
	const generalWindows = windows.filter((w) =>
		["five_hour", "seven_day", "primary", "secondary"].includes(w.id),
	);
	const tightest = generalWindows.reduce<(typeof windows)[number] | undefined>(
		(a, b) => (!a || b.usedPercent > a.usedPercent ? b : a),
		undefined,
	);
	const stale =
		account &&
		(failed ||
			now - new Date(account.fetchedAt).getTime() >= 10 * 60_000 ||
			windows.some((w) => w.resetsAt && new Date(w.resetsAt).getTime() <= now));
	const state = !supported
		? "unavailable"
		: loading
			? "loading"
			: !credentialKind
				? "unverified"
				: credentialKind === "api_key"
					? "api"
					: !account || account.status !== "ok" || !tightest
						? "unavailable"
						: stale
							? "stale"
							: "ready";
	return { account, tightest, state };
}
