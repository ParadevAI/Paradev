import {
	type AgentModelCatalog,
	type CatalogEffort,
	DEFAULT_ALIAS_MODEL_ID,
	getAgentEffortSupport,
} from "@superset/shared/agent-models";

/**
 * Levels a chat runtime reported for its default model. Agents with no bundled
 * ladder have levels per model, and only the default model's are known.
 */
export function defaultModelEfforts(input: {
	presetId: string | null;
	surface: "chat" | "terminal" | undefined;
	catalog:
		| Pick<AgentModelCatalog, "defaultModel" | "defaultEfforts">
		| undefined;
	launchModel: string | null;
}): CatalogEffort[] | undefined {
	const { presetId, surface, catalog, launchModel } = input;
	if (surface !== "chat" || !presetId || getAgentEffortSupport(presetId))
		return undefined;
	if (launchModel && launchModel !== catalog?.defaultModel?.id)
		return undefined;
	const efforts = catalog?.defaultEfforts?.filter(
		(effort) => effort.id !== DEFAULT_ALIAS_MODEL_ID,
	);
	return efforts?.length ? efforts : undefined;
}
