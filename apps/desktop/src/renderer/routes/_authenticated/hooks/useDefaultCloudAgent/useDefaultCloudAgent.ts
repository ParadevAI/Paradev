import { useCloudAgentChoices } from "renderer/hooks/useCloudAgentChoices";
import { AGENT_STORAGE_KEY } from "renderer/routes/_authenticated/components/DashboardNewWorkspaceModal/components/DashboardNewWorkspaceForm/PromptGroup/types";
import { useCloudAccountAgents } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { pickDefaultCloudAgent } from "./utils/pickDefaultCloudAgent";

/** The agent a cloud workspace starts with when nobody picked one: the last one chosen if it is set up, else one the person has an account for, else pdev, else the last one chosen or the first offered. */
export function useDefaultCloudAgent({
	enabled = true,
}: {
	enabled?: boolean;
} = {}): string | null {
	const agents = useCloudAgentChoices();
	const { agents: accountAgents, hasAccount } = useCloudAccountAgents({
		enabled,
	});
	return pickDefaultCloudAgent({
		agentIds: agents.map((agent) => agent.id),
		saved: window.localStorage.getItem(AGENT_STORAGE_KEY),
		withAccount:
			hasAccount === undefined
				? undefined
				: accountAgents
						.filter((agent) => agent.cloudAccountLabel !== null)
						.map((agent) => agent.id),
	});
}
