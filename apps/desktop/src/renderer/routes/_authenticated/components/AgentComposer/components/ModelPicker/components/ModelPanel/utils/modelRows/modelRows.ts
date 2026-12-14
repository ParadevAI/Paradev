import type { SessionConfigOption } from "@superset/chat/protocol";
import {
	AGENT_DEFAULT_OPTION_ID,
	collapseModelVariants,
	DEFAULT_ALIAS_MODEL_ID,
	type ModelMetadata,
} from "@superset/shared/agent-models";
import type { AgentChoice } from "../../../../types";

export type ModelRow = {
	presetId: string;
	/** Stable row identity, and the key a favorite stores. */
	id: string;
	/** The value the agent accepts; absent means "no model override". */
	value?: string;
	label: string;
	description?: string;
	agentLabel?: string;
	hint?: string;
	metadata?: ModelMetadata;
	selected?: boolean;
};

/** The picker's "Default" choice, whichever id the runtime reported it under. */
export function isDefaultModelId(id: string): boolean {
	return id === AGENT_DEFAULT_OPTION_ID || id === DEFAULT_ALIAS_MODEL_ID;
}

/**
 * The rows an agent tab shows. The selected agent lists the options its runtime
 * reported; every other agent lists its catalog behind one Default row, so a
 * Default favorite matches the same row whether that agent is selected or not.
 * `keepDefault` adds a Default row with no value when the runtime reports none,
 * so a stored Default favorite stays visible but sends nothing to that runtime.
 */
export function modelRows(input: {
	presetId: string;
	currentPresetId: string;
	model: SessionConfigOption | undefined;
	agent: AgentChoice | undefined;
	defaultOptionId: string | undefined;
	defaultLabel: string;
	keepDefault?: boolean;
}): ModelRow[] {
	const {
		agent,
		currentPresetId,
		defaultLabel,
		defaultOptionId,
		keepDefault,
		model,
		presetId,
	} = input;
	if (presetId === currentPresetId && model) {
		const rows = model.options.map((option) => {
			const isDefault =
				isDefaultModelId(option.id) || option.id === defaultOptionId;
			return {
				...agent?.models.find((entry) => entry.id === option.id),
				...option,
				id: isDefault ? AGENT_DEFAULT_OPTION_ID : option.id,
				value: option.id,
				selected: undefined,
				...(isDefault ? { label: defaultLabel } : {}),
				...(option.id === DEFAULT_ALIAS_MODEL_ID
					? { hint: option.description }
					: {}),
				...(option.id === defaultOptionId
					? { hint: agent?.defaultModelLabel }
					: {}),
				presetId,
			};
		});
		const unique: typeof rows = [];
		const seen = new Map<string, number>();
		for (const row of rows) {
			const index = seen.get(row.id);
			if (index === undefined) {
				seen.set(row.id, unique.length);
				unique.push(row);
			} else if (row.value === model.currentValue) {
				unique[index] = row;
			}
		}
		return keepDefault && !seen.has(AGENT_DEFAULT_OPTION_ID)
			? [
					{ presetId, id: AGENT_DEFAULT_OPTION_ID, label: defaultLabel },
					...unique,
				]
			: unique;
	}
	const models =
		presetId === currentPresetId
			? []
			: collapseModelVariants(agent?.models ?? []);
	return [
		{
			presetId,
			id: AGENT_DEFAULT_OPTION_ID,
			label: defaultLabel,
			hint: agent?.defaultModelLabel,
			...(presetId === currentPresetId ? { selected: true } : {}),
		},
		...models.map((entry) => ({ ...entry, presetId })),
	];
}

export function rowKey(row: Pick<ModelRow, "presetId" | "id">): string {
	return `${row.presetId}:${row.id}`;
}
