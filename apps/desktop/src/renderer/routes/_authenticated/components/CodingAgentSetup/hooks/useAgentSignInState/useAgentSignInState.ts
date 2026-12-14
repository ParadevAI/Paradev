import { useHostUsageLogins } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useHostUsageLogins";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import type { CodingAgentId } from "../../constants";
import {
	type AgentSignInState,
	agentSignInState,
} from "../../utils/agentSignInState";

export function useAgentSignInState(
	agent: CodingAgentId,
	enabled: boolean,
): AgentSignInState & { isLoading: boolean } {
	const { activeHostUrl } = useLocalHostService();
	const logins = useHostUsageLogins(activeHostUrl, enabled, { poll: false });
	const { routerQuery } = useAgentAccounts(enabled ? activeHostUrl : null);
	const router = routerQuery.isLoading ? undefined : (routerQuery.data ?? null);
	return {
		...agentSignInState(agent, logins.data, router),
		isLoading: logins.isLoading || routerQuery.isLoading,
	};
}
