import {
	type AgentEffortOption,
	type AgentModelOption,
	type CatalogModel,
	filterModelCatalog,
	findModelLevel,
	getAgentEffortSupport,
	getAgentModelSupport,
	getAgentPickerEfforts,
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

export interface AgentLaunchPreferencesInput {
	presetId: string | null;
	modelByAgent: Record<string, string>;
	effortByAgent: Record<string, string>;
	surface: "chat" | "terminal";
	discoveredModels?: CatalogModel[];
	settled?: boolean;
}

export function resolveAgentLaunchPreferences({
	presetId,
	modelByAgent,
	effortByAgent,
	surface,
	discoveredModels,
	settled = false,
}: AgentLaunchPreferencesInput): AgentLaunchPreferences {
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
	const efforts = getAgentPickerEfforts({
		presetId,
		model: model?.id,
		reported: catalogEfforts,
		remoteTerminal: surface === "terminal",
	});
	const effort =
		efforts.find((option) => option.id === effortByAgent[presetId]) ??
		efforts.find((option) => option.id === level?.effort.id) ??
		null;
	return { models, efforts, model, effort };
}

type SavedPreferences = Omit<
	AgentLaunchPreferencesInput,
	"discoveredModels" | "settled"
>;

/** The saved level a terminal host must report before a launch sends it. */
export function effortAwaitingHost({
	presetId,
	effortByAgent,
	surface,
}: SavedPreferences): string | undefined {
	if (!presetId || surface !== "terminal") return undefined;
	const saved = effortByAgent[presetId];
	return getAgentEffortSupport(presetId)?.efforts.find(
		(effort) => effort.id === saved,
	)?.requiresKnownSupport
		? saved
		: undefined;
}

/** Asks the host for its catalog only when the saved level needs it. */
export async function resolveHostLaunchPreferences(
	saved: SavedPreferences,
	loadCatalog: () => Promise<CatalogModel[] | undefined>,
): Promise<AgentLaunchPreferences> {
	if (!effortAwaitingHost(saved)) return resolveAgentLaunchPreferences(saved);
	const discoveredModels = await loadCatalog().catch(() => undefined);
	return resolveAgentLaunchPreferences({
		...saved,
		discoveredModels,
		settled: discoveredModels !== undefined,
	});
}
