import { acpHarnessForPreset } from "@superset/chat/core";
import { getAgentModelSupport } from "@superset/shared/agent-models";
import { useEffect, useMemo, useRef } from "react";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import {
	useAcpChatEnabled,
	useAcpChatSettled,
} from "renderer/hooks/useAcpChatEnabled";
import { useAgentModelCatalog } from "renderer/hooks/useAgentModelCatalog";
import type { AgentChoice } from "../../types";
import { launchPresetIdOf } from "./launchPresetIdOf";

export function useLaunchModelCatalogs({
	agents,
	selectedAgent,
	hostUrl,
	projectId,
	workspaceId,
	customAgentsChat = false,
}: {
	agents: readonly AgentSelectAgent[];
	selectedAgent: string;
	hostUrl: string | null;
	projectId?: string;
	workspaceId?: string;
	/** Whether custom agents that run claude or codex open in chat here. */
	customAgentsChat?: boolean;
}) {
	const acpChatEnabled = useAcpChatEnabled();
	const acpChatSettled = useAcpChatSettled();
	const modelAgents = useMemo(
		() =>
			agents.flatMap((agent) => {
				const presetId = launchPresetIdOf(agent, customAgentsChat);
				const chat = acpChatEnabled && Boolean(acpHarnessForPreset(presetId));
				if (!chat && !getAgentModelSupport(presetId)) return [];
				return [
					{
						...agent,
						surface: chat ? ("chat" as const) : ("terminal" as const),
					},
				];
			}),
		[agents, acpChatEnabled, customAgentsChat],
	);
	const catalogs = useAgentModelCatalog(
		acpChatSettled ? hostUrl : null,
		modelAgents,
		acpChatEnabled ? "chat" : "terminal",
		workspaceId,
		projectId,
	);
	const catalog = catalogs[selectedAgent];
	const load = useRef(catalog?.load);
	load.current = catalog?.load;
	useEffect(() => {
		if (catalog?.key) load.current?.();
	}, [catalog?.key]);

	const choices: AgentChoice[] = agents.map((agent) => {
		const entry = catalogs[agent.id];
		return {
			presetId: agent.id,
			iconId: agent.iconId ?? agent.presetId,
			label: agent.label,
			loading: entry?.loading,
			onLoad: entry?.load,
			catalogKey: entry?.key,
			models: entry?.models ?? [
				...(getAgentModelSupport(launchPresetIdOf(agent, customAgentsChat))
					?.models ?? []),
			],
		};
	});
	return { catalog, choices };
}
