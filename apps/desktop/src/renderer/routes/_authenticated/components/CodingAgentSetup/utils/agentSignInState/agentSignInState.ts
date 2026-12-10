import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageLogins } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useHostUsageLogins";
import { isUsableRouterAccount } from "renderer/routes/_authenticated/components/AgentAccounts/utils/routerUsageAccounts";
import type { CodingAgentId } from "../../constants";

export interface AgentSignInState {
	/** Null while the host has not answered. */
	signedIn: boolean | null;
	account: string | null;
	viaRouter: boolean;
}

export interface RouterSignIn {
	accounts: RouterAccount[];
	/** Older hosts send no localDefaultAgents. */
	localDefaultAgents?: string[];
}

const UNKNOWN: AgentSignInState = {
	signedIn: null,
	account: null,
	viaRouter: false,
};

function routedAccount(
	agent: CodingAgentId,
	router: RouterSignIn,
): RouterAccount | null {
	if (router.localDefaultAgents?.includes(agent)) return null;
	const usable = router.accounts
		.filter(
			(account) => account.agent === agent && isUsableRouterAccount(account),
		)
		.sort((a, b) => a.priority - b.priority);
	return usable.find((account) => account.isDefault) ?? usable[0] ?? null;
}

function localSignIn(
	agent: CodingAgentId,
	logins: UsageLogins,
): AgentSignInState {
	if (agent === "claude") {
		return {
			// Older hosts send no claudeDefaultSignedIn.
			signedIn:
				logins.claudeDefaultSignedIn ??
				logins.claudeDefaultFingerprint !== null,
			account: logins.claudeDefaultEmail ?? null,
			viaRouter: false,
		};
	}
	return {
		signedIn: Boolean(logins.codex[0]?.fingerprint),
		account: null,
		viaRouter: false,
	};
}

/** `router` is undefined while it loads, and null when the host gives none. */
export function agentSignInState(
	agent: CodingAgentId,
	logins: UsageLogins | null | undefined,
	router: RouterSignIn | null | undefined,
): AgentSignInState {
	const routed = router ? routedAccount(agent, router) : null;
	if (routed) {
		return {
			signedIn: true,
			account: routed.email ?? `${routed.label ?? ""} ${routed.hint}`.trim(),
			viaRouter: true,
		};
	}
	if (!logins) return UNKNOWN;
	const local = localSignIn(agent, logins);
	return local.signedIn === false && router === undefined ? UNKNOWN : local;
}
