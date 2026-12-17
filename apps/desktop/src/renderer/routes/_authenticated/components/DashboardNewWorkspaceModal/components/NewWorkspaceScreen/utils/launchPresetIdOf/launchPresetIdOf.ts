import { acpHarnessForPreset } from "@superset/chat/core";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";

export function launchPresetIdOf(agent: AgentSelectAgent): string {
	return agent.launchPresetId ?? agent.presetId ?? agent.iconId ?? agent.id;
}

export function chatPresetIdOf(agent: AgentSelectAgent): string {
	return agent.chatPresetId ?? launchPresetIdOf(agent);
}

export function effectiveLaunchPresetIdOf(
	agent: AgentSelectAgent,
	acpChatEnabled: boolean,
): string {
	const chatPresetId = chatPresetIdOf(agent);
	return acpChatEnabled && acpHarnessForPreset(chatPresetId)
		? chatPresetId
		: launchPresetIdOf(agent);
}
