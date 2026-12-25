import {
	isCustomPreset,
	resolveLaunchSelection,
} from "@superset/shared/agent-models";
import { useMemo } from "react";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import { useAcpChatEnabled } from "renderer/hooks/useAcpChatEnabled";
import { usePresetChoice } from "renderer/hooks/usePresetChoice";
import {
	launchPresetIdOf,
	useLaunchModelCatalogs,
} from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/hooks/useLaunchModelCatalogs";
import {
	EFFORT_STORAGE_KEY,
	MODEL_STORAGE_KEY,
} from "../../../DashboardNewWorkspaceForm/PromptGroup/types";
import { savedChoiceKeyOf } from "../../utils/savedChoiceKeyOf";

/**
 * The model and effort a launch sends, always concrete. An agent with a chat
 * runtime is asked through it when chat is on; every other agent launches in
 * a terminal and is asked there.
 */
export function useLaunchSelection({
	agents,
	selectedAgent,
	hostUrl,
	projectId,
}: {
	agents: readonly AgentSelectAgent[];
	selectedAgent: string;
	hostUrl: string | null;
	projectId?: string;
}) {
	const { catalog, choices } = useLaunchModelCatalogs({
		agents,
		selectedAgent,
		hostUrl,
		projectId,
	});
	const acpChatEnabled = useAcpChatEnabled();
	const selected = agents.find((agent) => agent.id === selectedAgent);
	const selectedPresetId = selected
		? launchPresetIdOf(selected, acpChatEnabled)
		: null;
	const preferReported = isCustomPreset(selected?.presetId ?? "");
	const savedChoiceKey = selected ? savedChoiceKeyOf(selected) : null;
	const [savedModel, setModel] = usePresetChoice(
		MODEL_STORAGE_KEY,
		savedChoiceKey,
	);
	const [savedEffort, setEffort] = usePresetChoice(
		EFFORT_STORAGE_KEY,
		savedChoiceKey,
	);

	const selection = useMemo(
		() =>
			resolveLaunchSelection({
				presetId: selectedPresetId,
				saved: { model: savedModel, effort: savedEffort },
				catalog,
				preferReported,
			}),
		[preferReported, selectedPresetId, savedModel, savedEffort, catalog],
	);
	return {
		choices,
		selection,
		setModel,
		setEffort,
		launchModel: selection.launchModel,
		launchEffort: selection.launchEffort,
	};
}
