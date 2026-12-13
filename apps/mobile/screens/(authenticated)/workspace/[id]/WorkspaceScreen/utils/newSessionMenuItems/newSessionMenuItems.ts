import type { AgentConfigSummary } from "@/screens/(authenticated)/hooks/useHostAgentConfigs/utils/agentConfigSummary";

export interface NewSessionMenuItem {
	config: AgentConfigSummary;
	iconAgentId: string;
	subtitle: string | undefined;
}

/** The + menu's agents, each saying what it starts; null when none are known, so + opens the sheet. */
export function newSessionMenuItems(
	configs: readonly AgentConfigSummary[] | undefined,
	describe: (config: AgentConfigSummary) => string | undefined,
): readonly NewSessionMenuItem[] | null {
	if (!configs?.length) return null;
	return configs.map((config) => ({
		config,
		iconAgentId: config.iconId ?? config.presetId,
		subtitle: describe(config),
	}));
}
