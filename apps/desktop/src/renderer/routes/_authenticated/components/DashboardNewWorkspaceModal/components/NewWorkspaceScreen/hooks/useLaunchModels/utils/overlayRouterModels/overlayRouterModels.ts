import {
	type AgentModelCatalog,
	type CatalogModel,
	isRouterModelPreset,
	resolveRouterModel,
} from "@superset/shared/agent-models";

/** The router's list for a routed agent, with what the machine reported for the same releases. */
export function overlayRouterModels<T extends AgentModelCatalog>(
	presetId: string,
	machine: T,
	routed: readonly CatalogModel[] | undefined,
): T {
	if (!routed?.length || !isRouterModelPreset(presetId)) return machine;
	const reportedFor = (id: string) =>
		machine.models.find((model) => model.id === id) ??
		machine.models.find(
			(model) => resolveRouterModel(presetId, model.id, routed) === id,
		);
	return {
		...machine,
		availability: "reported",
		models: routed.map((model) => ({ ...reportedFor(model.id), ...model })),
	};
}
