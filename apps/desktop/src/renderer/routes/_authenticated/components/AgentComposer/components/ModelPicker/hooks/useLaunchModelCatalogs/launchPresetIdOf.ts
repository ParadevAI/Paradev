import type { AgentSelectAgent } from "renderer/components/AgentSelect";

/**
 * The preset an agent launches as. With `customAgentsChat`, a custom agent that
 * runs claude or codex launches as that CLI, since it opens in chat.
 */
export function launchPresetIdOf(
	agent: AgentSelectAgent,
	customAgentsChat = false,
): string {
	return (
		(customAgentsChat ? agent.chatPresetId : undefined) ??
		agent.launchPresetId ??
		agent.presetId ??
		agent.iconId ??
		agent.id
	);
}
