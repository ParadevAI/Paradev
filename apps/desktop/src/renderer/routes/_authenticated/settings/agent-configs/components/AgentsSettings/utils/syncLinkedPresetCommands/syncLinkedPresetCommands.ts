import type { HostAgentConfig } from "@superset/host-service/settings";
import { getAgentCommandText } from "renderer/lib/agent-launch-command";

interface LinkedPreset {
	id: string;
	agentId?: string;
	commands: string[];
}

// A terminal script launches its stored `commands` when the agent config is
// not loaded, so they must follow the agent's command.
export function syncLinkedPresetCommands(
	presets: readonly LinkedPreset[],
	agent: HostAgentConfig,
	setCommands: (presetId: string, commands: string[]) => void,
): void {
	const commandText = getAgentCommandText(agent);
	if (commandText.trim().length === 0) return;
	for (const preset of presets) {
		if (preset.agentId !== agent.id && preset.agentId !== agent.presetId) {
			continue;
		}
		if (preset.commands.length === 1 && preset.commands[0] === commandText) {
			continue;
		}
		setCommands(preset.id, [commandText]);
	}
}
