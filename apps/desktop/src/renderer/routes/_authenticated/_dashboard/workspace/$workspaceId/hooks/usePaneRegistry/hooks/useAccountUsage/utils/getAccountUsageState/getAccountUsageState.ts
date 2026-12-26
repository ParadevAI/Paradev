import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import {
	type AgentAccount,
	agentAccountName,
	sessionAgentAccount,
} from "renderer/routes/_authenticated/utils/agentAccounts";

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
	chat,
	routed,
	routingKnown,
	accounts,
	logins,
	loading,
	quotaFailed,
	routerFailed,
	now,
}: {
	supported: boolean;
	identity: Identity | null | undefined;
	/**
	 * A chat's login is captured before the agent wrapper sends it to the router. A terminal's
	 * hook reports no login for a routed launch, so a login it reports rules the router out.
	 */
	chat: boolean;
	/** The router account new launches of the agent use. */
	routed?: AgentAccount;
	/** False until the router accounts are read: until then a local login is not proof of a local session. */
	routingKnown: boolean;
	accounts: UsageAccount[];
	/** The local logins before dedupe. */
	logins: readonly UsageAccount[];
	loading: boolean;
	quotaFailed: boolean;
	routerFailed: boolean;
	now: number;
}) {
	const readableLogins = logins.filter((login) => login.status === "ok");
	const onRouter = routed && (chat || !identity) ? routed : undefined;
	const account =
		onRouter ??
		(identity && identity.source !== "environment"
			? (sessionAgentAccount(readableLogins, identity) ??
				sessionAgentAccount(accounts, identity, logins))
			: undefined);
	const credentialKind = onRouter?.credentialKind ?? identity?.credentialKind;
	const failed = onRouter && !onRouter.login ? routerFailed : quotaFailed;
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
	const runsOn =
		state === "loading" || !account || (chat && !routingKnown)
			? undefined
			: {
					managed: onRouter !== undefined,
					name: agentAccountName(account) ?? undefined,
				};
	return { account, tightest, state, runsOn };
}
