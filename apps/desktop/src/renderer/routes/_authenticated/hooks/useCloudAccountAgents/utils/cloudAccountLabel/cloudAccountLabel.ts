import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import {
	agentAccountName,
	cloudRouterAccount,
} from "renderer/routes/_authenticated/utils/agentAccounts";

/** The account a cloud workspace runs the agent on, or null when the person has none that works. */
export function cloudAccountLabel(
	agent: { id: string; label: string; builtIn: boolean },
	accounts: readonly RouterAccount[],
): string | null {
	if (agent.builtIn) return null;
	const account = cloudRouterAccount(agent.id, accounts);
	return account ? (agentAccountName(account) ?? agent.label) : null;
}
