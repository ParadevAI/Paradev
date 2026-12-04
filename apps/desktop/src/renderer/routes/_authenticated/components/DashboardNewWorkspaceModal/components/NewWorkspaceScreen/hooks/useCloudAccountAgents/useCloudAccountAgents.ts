import { useMemo } from "react";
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

/** The cloud agents that need an account, each with the account it has, if any. */
export function useCloudAccountAgents({
	enabled = true,
}: {
	enabled?: boolean;
} = {}) {
	const query = cloudTrpc.agentCredential.list.useQuery(undefined, {
		enabled,
	});
	const agents = useMemo<CloudAccountAgent[]>(
		() =>
			listCloudAccountAgents().map((agent) => {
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
		[query.data],
	);
	return {
		agents,
		hasAccount: query.data
			? agents.some((agent) => agent.cloudAccountLabel !== null)
			: undefined,
		isError: query.isError,
	};
}
