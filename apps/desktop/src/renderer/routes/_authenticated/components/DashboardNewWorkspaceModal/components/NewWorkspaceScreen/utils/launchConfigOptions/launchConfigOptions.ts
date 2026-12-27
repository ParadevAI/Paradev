import type { SessionConfigOption } from "@superset/chat/protocol";
import {
	collapsedModelId,
	collapseModelVariants,
	type LaunchSelection,
	MODEL_TRAITS,
	type ModelTrait,
	modelTraitToggles,
} from "@superset/shared/agent-models";

export const LAUNCH_MODEL_OPTION_ID = "model";
export const LAUNCH_EFFORT_OPTION_ID = "effort";

export type LaunchConfigLabels = {
	model: string;
	effort: string;
	traits: Record<ModelTrait, string>;
	on: string;
	off: string;
};

/** The launch selection as the config options the composer's model picker renders. */
export function launchConfigOptions(
	{
		models,
		model,
		efforts,
		effort,
	}: Pick<LaunchSelection, "models" | "model" | "efforts" | "effort">,
	labels: LaunchConfigLabels,
): SessionConfigOption[] {
	const options: SessionConfigOption[] = [];
	if (models && model) {
		options.push({
			id: LAUNCH_MODEL_OPTION_ID,
			label: labels.model,
			category: "model",
			currentValue: collapsedModelId(models, model.id),
			options: collapseModelVariants(models).map(({ id, label }) => ({
				id,
				label,
			})),
		});
		const toggles = modelTraitToggles(models, model.id);
		for (const trait of MODEL_TRAITS) {
			const on = toggles[trait];
			if (on === undefined) continue;
			options.push({
				id: trait,
				label: labels.traits[trait],
				currentValue: on ? "on" : "off",
				options: [
					{ id: "on", label: labels.on },
					{ id: "off", label: labels.off },
				],
			});
		}
	}
	if (effort) {
		options.push({
			id: LAUNCH_EFFORT_OPTION_ID,
			label: labels.effort,
			category: "thought_level",
			currentValue: effort.id,
			options: efforts.map(({ id, label }) => ({ id, label })),
		});
	}
	return options;
}

export function isLaunchTraitOption(configId: string): configId is ModelTrait {
	return (MODEL_TRAITS as readonly string[]).includes(configId);
}
