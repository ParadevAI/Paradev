import { acpHarnessForPreset } from "@superset/chat/core";
import {
	getAgentModelSupport,
	resolveLaunchSelection,
} from "@superset/shared/agent-models";
import { useEffect, useMemo, useRef } from "react";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import {
	useAcpChatEnabled,
	useAcpChatSettled,
} from "renderer/hooks/useAcpChatEnabled";
import { useAgentModelCatalog } from "renderer/hooks/useAgentModelCatalog";
import { usePresetChoice } from "renderer/hooks/usePresetChoice";
import {
	EFFORT_STORAGE_KEY,
	MODEL_STORAGE_KEY,
} from "../../../DashboardNewWorkspaceForm/PromptGroup/types";
import { chatPresetIdOf, launchPresetIdOf } from "../../utils/launchPresetIdOf";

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
}: {
	agents: readonly AgentSelectAgent[];
	selectedAgent: string;
	selectedPresetId: string | null;
	hostUrl: string | null;
	projectId?: string;
}) {
	const acpChatEnabled = useAcpChatEnabled();
	const acpChatSettled = useAcpChatSettled();
	const modelAgents = useMemo(
		() =>
			agents.flatMap((agent) => {
				const presetId = launchPresetIdOf(agent);
				const chatPresetId = chatPresetIdOf(agent);
				const chat =
					acpChatEnabled && Boolean(acpHarnessForPreset(chatPresetId));
				if (!chat && !getAgentModelSupport(presetId)) return [];
				return [
					{
						...agent,
						surface: chat ? ("chat" as const) : ("terminal" as const),
					},
				];
			}),
		[agents, acpChatEnabled],
	);
	const catalogs = useAgentModelCatalog(
		acpChatSettled ? hostUrl : null,
		modelAgents,
		acpChatEnabled ? "chat" : "terminal",
		undefined,
		projectId,
	);
	const catalog = catalogs[selectedAgent];
	const [savedModel, setModel] = usePresetChoice(
		MODEL_STORAGE_KEY,
		selectedPresetId,
	);
	const [savedEffort, setEffort] = usePresetChoice(
		EFFORT_STORAGE_KEY,
		selectedPresetId,
	);

	const load = useRef(catalog?.load);
	load.current = catalog?.load;
	useEffect(() => {
		if (catalog?.key) load.current?.();
	}, [catalog?.key]);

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
		catalogs,
		selection,
		setModel,
		setEffort,
		launchModel: selection.launchModel,
		launchEffort: selection.launchEffort,
	};
}
