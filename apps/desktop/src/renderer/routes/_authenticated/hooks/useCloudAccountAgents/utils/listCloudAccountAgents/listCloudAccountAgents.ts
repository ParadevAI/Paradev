import {
	isCloudAgentId,
	signsInOnWorkspace,
} from "@superset/shared/cloud-agent-launch";
import { HOST_AGENT_PRESETS } from "@superset/shared/host-agent-presets";

/** Cloud agents that run on Paradev credits and take no account of their own. */
const BUILT_IN_AGENTS = new Set(["pdev"]);

export function isBuiltInCloudAgent(agentId: string): boolean {
	return BUILT_IN_AGENTS.has(agentId);
}

export interface CloudAccountAgentPreset {
	id: string;
	label: string;
	iconId: string;
	/** Ready for every member; there is no account to add. */
	builtIn: boolean;
}

export function listCloudAccountAgents(
	isAgentPresetEnabled: (presetId: string) => boolean,
): CloudAccountAgentPreset[] {
	return HOST_AGENT_PRESETS.filter(
		(preset) =>
			isCloudAgentId(preset.presetId) &&
			!signsInOnWorkspace(preset.presetId) &&
			isAgentPresetEnabled(preset.presetId),
	).map((preset) => ({
		id: preset.presetId,
		label: preset.label,
		iconId: preset.presetId,
		builtIn: isBuiltInCloudAgent(preset.presetId),
	}));
}
