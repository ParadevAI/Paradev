import {
	type AgentEffortOption,
	type AgentModelCatalog,
	type CatalogEffort,
	getAgentEffortSupport,
	getAgentEfforts,
	getAgentModelSupport,
} from "@superset/shared/agent-models";

export type LaunchEffortOption = AgentEffortOption | CatalogEffort;

/**
 * Effort options for the launch picker. Per-model efforts reported by the
 * runtime take priority; on chat launches, ACP `thought_level` defaults also
 * cover `Default` and live-discovered models missing from bundled tables.
 */
export function resolveLaunchEfforts({
	presetId,
	selectedModel,
	discovered,
	isChatSurface,
}: {
	presetId: string | null;
	selectedModel: string | null;
	discovered?: Pick<
		AgentModelCatalog,
		"models" | "defaultModel" | "defaultEfforts"
	>;
	isChatSurface: boolean;
}): LaunchEffortOption[] {
	const selectedEntry = selectedModel
		? discovered?.models.find((entry) => entry.id === selectedModel)
		: undefined;
	if (selectedEntry?.efforts?.length) {
		return selectedEntry.efforts;
	}
	if (selectedModel === null) {
		if (isChatSurface) {
			if (discovered?.defaultEfforts?.length) {
				return discovered.defaultEfforts;
			}
			const defaultEntry = discovered?.defaultModel
				? discovered.models.find(
						(entry) => entry.id === discovered.defaultModel?.id,
					)
				: undefined;
			if (defaultEntry?.efforts?.length) {
				return defaultEntry.efforts;
			}
		}
		return presetId ? getAgentEfforts(presetId) : [];
	}
	if (presetId && getAgentEffortSupport(presetId)) {
		const isBundledModel = getAgentModelSupport(presetId)?.models.some(
			(entry) => entry.id === selectedModel,
		);
		if (isBundledModel) {
			return getAgentEfforts(presetId, selectedModel);
		}
	}
	if (!isChatSurface || selectedEntry?.metadata?.reasoning === false) {
		return [];
	}
	return discovered?.defaultEfforts ?? [];
}
