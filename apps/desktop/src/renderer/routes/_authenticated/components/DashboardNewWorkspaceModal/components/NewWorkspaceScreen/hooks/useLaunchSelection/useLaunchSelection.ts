import { resolveLaunchSelection } from "@superset/shared/agent-models";
import { useMemo } from "react";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import { usePresetChoice } from "renderer/hooks/usePresetChoice";
import { useLaunchModelCatalogs } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/hooks/useLaunchModelCatalogs";
import {
	EFFORT_STORAGE_KEY,
	MODEL_STORAGE_KEY,
} from "../../../DashboardNewWorkspaceForm/PromptGroup/types";

/**
 * The model and effort a launch sends, always concrete. An agent with a chat
 * runtime is asked through it when chat is on; every other agent launches in
 * a terminal and is asked there.
 */
export function useLaunchSelection({
	agents,
	selectedAgent,
	selectedPresetId,
	hostUrl,
	projectId,
	customAgentsChat,
}: {
	agents: readonly AgentSelectAgent[];
	selectedAgent: string;
	selectedPresetId: string | null;
	hostUrl: string | null;
	projectId?: string;
	customAgentsChat?: boolean;
}) {
	const { catalog, choices } = useLaunchModelCatalogs({
		agents,
		selectedAgent,
		hostUrl,
		projectId,
		customAgentsChat,
	});
	const [savedModel, setModel] = usePresetChoice(
		MODEL_STORAGE_KEY,
		selectedPresetId,
	);
	const [savedEffort, setEffort] = usePresetChoice(
		EFFORT_STORAGE_KEY,
		selectedPresetId,
	);

	const selection = useMemo(
		() =>
			resolveLaunchSelection({
				presetId: selectedPresetId,
				saved: { model: savedModel, effort: savedEffort },
				catalog,
			}),
		[selectedPresetId, savedModel, savedEffort, catalog],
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
