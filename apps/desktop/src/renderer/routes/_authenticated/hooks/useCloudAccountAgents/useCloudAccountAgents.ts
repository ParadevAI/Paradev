import { useMemo } from "react";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { cloudAccountLabel } from "./utils/cloudAccountLabel";
import {
	type CloudAccountAgentPreset,
	listCloudAccountAgents,
} from "./utils/listCloudAccountAgents";

export interface CloudAccountAgent extends CloudAccountAgentPreset {
	/** Label of the account cloud workspaces use, once one is added. */
	cloudAccountLabel: string | null;
}

/** Whether a cloud workspace can run this agent now. */
export function isCloudAgentReady(agent: CloudAccountAgent): boolean {
	return agent.builtIn || agent.cloudAccountLabel !== null;
}

/** The cloud agents, each with the account it has, if any. `hasAccount` does not count built-in agents. */
export function useCloudAccountAgents({
	enabled = true,
}: {
	enabled?: boolean;
} = {}) {
	const isAgentPresetEnabled = useIsAgentPresetEnabled();
	const { activeHostUrl } = useLocalHostService();
	const { routerQuery: query } = useAgentAccounts(
		enabled ? activeHostUrl : null,
	);
	const accounts = query.data?.accounts;
	const agents = useMemo<CloudAccountAgent[]>(
		() =>
			listCloudAccountAgents(isAgentPresetEnabled).map((agent) => ({
				...agent,
				cloudAccountLabel: cloudAccountLabel(agent, accounts ?? []),
			})),
		[accounts, isAgentPresetEnabled],
	);
	return {
		agents,
		hasAccount: accounts
			? agents.some((agent) => agent.cloudAccountLabel !== null)
			: undefined,
		isError: query.isError || (enabled && !activeHostUrl),
		/** Null when the host service is not running. */
		error: query.error,
		invalidate: query.invalidate,
	};
}
