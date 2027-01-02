import { useHostRouterAccounts } from "renderer/hooks/host-service/useHostAgentRouter";
import { useHostUsageLogins } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useHostUsageLogins";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import type { CodingAgentId } from "../../constants";
import {
	type AgentSignInState,
	agentSignInState,
} from "../../utils/agentSignInState";

export function useAgentSignInState(
	agent: CodingAgentId,
	status: { installed: boolean; grokSignedIn?: boolean } | undefined,
): AgentSignInState & { isLoading: boolean } {
	const { activeHostUrl } = useLocalHostService();
	const enabled = status?.installed === true && agent !== "grok";
	const logins = useHostUsageLogins(activeHostUrl, enabled, { poll: false });
	const routerQuery = useHostRouterAccounts(enabled ? activeHostUrl : null);
	const router = routerQuery.isLoading ? undefined : (routerQuery.data ?? null);
	return {
		...agentSignInState(agent, logins.data, router, status?.grokSignedIn),
		isLoading: logins.isLoading || routerQuery.isLoading,
	};
}
