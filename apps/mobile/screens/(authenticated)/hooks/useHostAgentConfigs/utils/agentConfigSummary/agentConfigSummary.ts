/** What the app keeps of a host agent config: never its env, which holds account keys. */
export interface AgentConfigSummary {
	id: string;
	presetId: string;
	iconId: string | null;
	label: string;
	command: string;
	order: number;
}

export function agentConfigSummary(
	config: AgentConfigSummary,
): AgentConfigSummary {
	return {
		id: config.id,
		presetId: config.presetId,
		iconId: config.iconId,
		label: config.label,
		command: config.command,
		order: config.order,
	};
}
