import { isCloudAgentId } from "@superset/shared/cloud-agent-launch";
import { HOST_AGENT_PRESETS } from "@superset/shared/host-agent-presets";

/** Cloud agents that run on Paradev credits and take no account of their own. */
const AGENTS_WITHOUT_ACCOUNTS = new Set(["pdev"]);

export interface CloudAccountAgentPreset {
	id: string;
	label: string;
	iconId: string;
}

export function listCloudAccountAgents(): CloudAccountAgentPreset[] {
	return HOST_AGENT_PRESETS.filter(
		(preset) =>
			isCloudAgentId(preset.presetId) &&
			!AGENTS_WITHOUT_ACCOUNTS.has(preset.presetId),
	).map((preset) => ({
		id: preset.presetId,
		label: preset.label,
		iconId: preset.presetId,
	}));
}
