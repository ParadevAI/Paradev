import type { AgentSelectAgent } from "renderer/components/AgentSelect";

export function launchPresetIdOf(
	agent: AgentSelectAgent,
	chatEnabled: boolean,
): string {
	return (
		(chatEnabled ? agent.chatPresetId : undefined) ??
		agent.launchPresetId ??
		agent.presetId ??
		agent.iconId ??
		agent.id
	);
}
