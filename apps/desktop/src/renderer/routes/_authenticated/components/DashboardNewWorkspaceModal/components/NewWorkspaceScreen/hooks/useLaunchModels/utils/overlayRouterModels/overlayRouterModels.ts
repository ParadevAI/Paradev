import {
	type AgentModelCatalog,
	type CatalogModel,
	isRouterModelPreset,
	withRouterModels,
} from "@superset/shared/agent-models";

/** The router's list for a routed agent, with what the machine reported for the same ids. */
export function overlayRouterModels<T extends AgentModelCatalog>(
	presetId: string,
	machine: T,
	routed: readonly CatalogModel[] | undefined,
): T {
	if (!routed?.length || !isRouterModelPreset(presetId)) return machine;
	const reported = new Map(machine.models.map((model) => [model.id, model]));
	return {
		...machine,
		availability: "reported",
		models: withRouterModels(presetId, routed).map((model) => ({
			...reported.get(model.id),
			...model,
		})),
	};
}
