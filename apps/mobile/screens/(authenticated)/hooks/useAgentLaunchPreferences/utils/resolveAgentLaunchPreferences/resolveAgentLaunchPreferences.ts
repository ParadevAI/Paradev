import {
	type AgentModelCatalog,
	filterModelCatalog,
	type LaunchSelection,
	resolveLaunchSelection,
} from "@superset/shared/agent-models";

export type AgentLaunchPreferences = LaunchSelection;

export interface AgentLaunchPreferencesInput {
	presetId: string | null;
	modelByAgent: Record<string, string>;
	effortByAgent: Record<string, string>;
	catalog?: Pick<AgentModelCatalog, "models" | "defaultModel"> &
		Partial<Pick<AgentModelCatalog, "availability">>;
}

export function resolveAgentLaunchPreferences({
	presetId,
	modelByAgent,
	effortByAgent,
	catalog,
}: AgentLaunchPreferencesInput): AgentLaunchPreferences {
	const saved = presetId
		? { model: modelByAgent[presetId], effort: effortByAgent[presetId] }
		: {};
	return resolveLaunchSelection({
		presetId,
		saved,
		catalog: catalog && {
			...catalog,
			models: filterModelCatalog(catalog.models, {
				requireTools: true,
				requireTextOutput: true,
				includeDeprecated: false,
				selectedId: saved.model,
			}),
		},
	});
}
