import {
	type AgentEffortOption,
	type AgentModelOption,
	type CatalogModel,
	filterModelCatalog,
	findModelLevel,
	getAgentEfforts,
	getAgentModelSupport,
} from "@superset/shared/agent-models";

export interface AgentLaunchPreferences {
	/** Curated models the preset offers; undefined when it has no model flag. */
	models: AgentModelOption[] | undefined;
	/** Efforts the preset offers next to `model`; empty when it has none. */
	efforts: AgentEffortOption[];
	/** The remembered pick, or null for the agent's own default. */
	model: AgentModelOption | null;
	effort: AgentEffortOption | null;
	/** The model the agent runs with no pick, when its runtime says. */
	defaultModelLabel?: string;
	/** The effort the agent's default model runs at, when its runtime says. */
	defaultEffortLabel?: string;
}

const NO_PREFERENCES: AgentLaunchPreferences = {
	models: undefined,
	efforts: [],
	model: null,
	effort: null,
};

export function resolveAgentLaunchPreferences(
	presetId: string | null,
	modelByAgent: Record<string, string>,
	effortByAgent: Record<string, string>,
	discoveredModels?: CatalogModel[],
	settled = false,
): AgentLaunchPreferences {
	if (!presetId) return NO_PREFERENCES;
	const models = discoveredModels
		? filterModelCatalog(discoveredModels, {
				requireTools: true,
				requireTextOutput: true,
				includeDeprecated: false,
				selectedId: modelByAgent[presetId],
			})
		: getAgentModelSupport(presetId)?.models;
	const remembered = modelByAgent[presetId];
	const level = remembered
		? findModelLevel(discoveredModels ?? [], remembered)
		: undefined;
	const model =
		level?.model ??
		models?.find((option) => option.id === remembered) ??
		(remembered && !settled ? { id: remembered, label: remembered } : null);
	const catalogEfforts = discoveredModels?.find(
		(entry) => entry.id === model?.id,
	)?.efforts;
	const efforts = catalogEfforts?.length
		? catalogEfforts
		: model &&
				!getAgentModelSupport(presetId)?.models.some(
					(entry) => entry.id === model.id,
				)
			? []
			: getAgentEfforts(presetId, model?.id);
	const effort =
		efforts.find((option) => option.id === effortByAgent[presetId]) ??
		efforts.find((option) => option.id === level?.effort.id) ??
		null;
	return { models, efforts, model, effort };
}
