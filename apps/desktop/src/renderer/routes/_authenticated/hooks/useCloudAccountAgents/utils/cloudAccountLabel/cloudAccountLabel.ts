import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { isUsableRouterAccount } from "renderer/routes/_authenticated/components/AgentAccounts/utils/routerUsageAccounts";

/** The account a cloud workspace runs the agent on, or null when the person has none that works. */
export function cloudAccountLabel(
	agent: { id: string; label: string; builtIn: boolean },
	accounts: readonly RouterAccount[],
): string | null {
	if (agent.builtIn) return null;
	const usable = accounts.filter(
		(account) => account.agent === agent.id && isUsableRouterAccount(account),
	);
	const account = usable.find(({ isDefault }) => isDefault) ?? usable[0];
	return account ? (account.label ?? account.email ?? agent.label) : null;
}
