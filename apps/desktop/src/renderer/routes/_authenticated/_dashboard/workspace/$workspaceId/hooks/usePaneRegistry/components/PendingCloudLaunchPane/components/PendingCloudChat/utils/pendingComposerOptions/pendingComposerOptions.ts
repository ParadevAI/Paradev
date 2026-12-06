import { acpStartModes } from "@superset/chat/core";
import { getAgentModelSupport } from "@superset/shared/agent-models";
import type { PendingCloudLaunchPaneData } from "../../../../../../../../types";
import type { ComposerProps } from "../../../../../ChatSession/components/Composer";

const IGNORE = () => {};

export function pendingComposerOptions(
	data: PendingCloudLaunchPaneData,
	labels: { model: string; defaultModel: string },
): Pick<
	ComposerProps,
	| "configOptions"
	| "currentModeId"
	| "modes"
	| "onSetConfigOption"
	| "onSetMode"
> {
	const model = getAgentModelSupport(data.agentId)?.models.find(
		({ id }) => id === data.chatModelId,
	);
	const startModes = acpStartModes(data.agentId);
	const modelValue = model?.id ?? "default";
	return {
		configOptions: [
			{
				id: "model",
				label: labels.model,
				category: "model",
				currentValue: modelValue,
				options: [
					{ id: modelValue, label: model?.label ?? labels.defaultModel },
				],
			},
		],
		onSetConfigOption: IGNORE,
		...(startModes
			? {
					modes: startModes.modes.map((mode) => ({ ...mode })),
					currentModeId: data.chatModeId ?? startModes.defaultModeId,
					onSetMode: IGNORE,
				}
			: {}),
	};
}
