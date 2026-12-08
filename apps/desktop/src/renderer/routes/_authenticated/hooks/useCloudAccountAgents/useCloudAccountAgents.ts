import { useMemo } from "react";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	cloudAuthStateOf,
	isConfigured,
} from "renderer/routes/_authenticated/hooks/useAgentCredential";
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
	const query = cloudTrpc.agentCredential.list.useQuery(undefined, {
		enabled,
	});
	const agents = useMemo<CloudAccountAgent[]>(
		() =>
			listCloudAccountAgents(isAgentPresetEnabled).map((agent) => {
				const credential =
					query.data?.find((row) => row.agent === agent.id) ?? null;
				const added = isConfigured(cloudAuthStateOf(credential));
				return {
					...agent,
					cloudAccountLabel: added
						? (credential?.accountLabel ?? agent.label)
						: null,
				};
			}),
		[query.data, isAgentPresetEnabled],
	);
	return {
		agents,
		hasAccount: query.data
			? agents.some((agent) => agent.cloudAccountLabel !== null)
			: undefined,
		isError: query.isError,
	};
}
