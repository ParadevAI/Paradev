import { resolveAgentLaunchPresetId } from "@superset/shared/agent-models";

/** What the app keeps of a host agent config: never its env or command, which can hold account keys. */
export interface AgentConfigSummary {
	id: string;
	presetId: string;
	launchPresetId: string;
	iconId: string | null;
	label: string;
	order: number;
}

export function agentConfigSummary(
	config: Omit<AgentConfigSummary, "launchPresetId"> & { command: string },
): AgentConfigSummary {
	return {
		id: config.id,
		presetId: config.presetId,
		launchPresetId: resolveAgentLaunchPresetId(config.presetId, config.command),
		iconId: config.iconId,
		label: config.label,
		order: config.order,
	};
}
