import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageLogins } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useHostUsageLogins";
import {
	agentAccountName,
	routedRouterAccount,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import { CODING_AGENT_NAMES, type CodingAgentId } from "../../constants";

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

function localSignIn(
	agent: Exclude<CodingAgentId, "grok">,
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
	grokSignedIn?: boolean,
): AgentSignInState {
	if (agent === "grok") {
		return { signedIn: grokSignedIn ?? null, account: null, viaRouter: false };
	}
	const routed = router
		? routedRouterAccount(
				agent,
				router.accounts,
				router.localDefaultAgents?.includes(agent) ?? false,
			)
		: null;
	if (routed) {
		return {
			signedIn: true,
			account: agentAccountName(routed) ?? CODING_AGENT_NAMES[agent],
			viaRouter: true,
		};
	}
	if (!logins) return UNKNOWN;
	const local = localSignIn(agent, logins);
	return local.signedIn === false && router === undefined ? UNKNOWN : local;
}
