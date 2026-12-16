import { acpHarnessForPreset } from "@superset/chat/core";
import {
	getAgentModelSupport,
	isRouterModelPreset,
	resolveRouterModel,
} from "@superset/shared/agent-models";
import { useEffect, useMemo, useRef } from "react";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import { useHostRouterModels } from "renderer/hooks/host-service/useHostAgentRouter";
import {
	useAcpChatEnabled,
	useAcpChatSettled,
} from "renderer/hooks/useAcpChatEnabled";
import { useAgentModelCatalog } from "renderer/hooks/useAgentModelCatalog";
import { useAgentModelPreference } from "renderer/hooks/useAgentModelPreference";
import { launchPresetIdOf } from "../../utils/launchPresetIdOf";
import { defaultModelEfforts } from "./utils/defaultModelEfforts";
import { overlayRouterModels } from "./utils/overlayRouterModels";

/**
 * The models the launch picker offers and the one a launch sends. An agent
 * with a chat runtime is asked through it when chat is on; every other agent
 * launches in a terminal and is asked there. The Paradev router's list for the
 * person's account replaces the list of a routed agent, on any target.
 */
export function useLaunchModels({
	agents,
	selectedAgent,
	selectedPresetId,
	hostUrl,
	routerHostUrl,
	projectId,
	storageKey,
}: {
	agents: readonly AgentSelectAgent[];
	selectedAgent: string;
	selectedPresetId: string | null;
	hostUrl: string | null;
	/** The host on this machine: it asks the router with the person's sign-in. */
	routerHostUrl: string | null;
	projectId?: string;
	storageKey: string;
}) {
	const acpChatEnabled = useAcpChatEnabled();
	const acpChatSettled = useAcpChatSettled();
	const modelAgents = useMemo(
		() =>
			agents.flatMap((agent) => {
				const presetId = launchPresetIdOf(agent);
				const chat = acpChatEnabled && Boolean(acpHarnessForPreset(presetId));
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
	const machineCatalogs = useAgentModelCatalog(
		acpChatSettled ? hostUrl : null,
		modelAgents,
		acpChatEnabled ? "chat" : "terminal",
		undefined,
		projectId,
	);
	const routedPresetId =
		modelAgents
			.map((agent) => launchPresetIdOf(agent))
			.find(isRouterModelPreset) ?? null;
	const routed = useHostRouterModels(routerHostUrl, routedPresetId);
	const routedModels = routed.data?.models;
	const routedPending = routed.isLoading;
	const catalogs = Object.fromEntries(
		Object.entries(machineCatalogs).map(([agentId, machine]) => {
			const agent = modelAgents.find((entry) => entry.id === agentId);
			if (!agent || launchPresetIdOf(agent) !== routedPresetId)
				return [agentId, machine] as const;
			return [
				agentId,
				{
					...overlayRouterModels(routedPresetId, machine, routedModels),
					settled:
						Boolean(routedModels?.length) ||
						(machine.settled && !routedPending),
				},
			] as const;
		}),
	);
	const bundledSupport = selectedPresetId
		? getAgentModelSupport(selectedPresetId)
		: undefined;
	const discovered = catalogs[selectedAgent];
	const knownSupport =
		discovered &&
		(discovered.models.length > 0 || discovered.availability === "reported")
			? {
					presetId: selectedPresetId ?? selectedAgent,
					modelFlag: bundledSupport?.modelFlag ?? null,
					models: discovered.models,
				}
			: bundledSupport;
	const { selectedModel: rememberedModel, setSelectedModel } =
		useAgentModelPreference(storageKey, knownSupport ? selectedPresetId : null);
	const selectedModel =
		rememberedModel &&
		routedPresetId &&
		routedModels?.length &&
		selectedPresetId === routedPresetId
			? resolveRouterModel(routedPresetId, rememberedModel, routedModels)
			: rememberedModel;
	// A remembered model stays offered while its list is still on the way.
	const pickUnverified =
		selectedModel !== null &&
		discovered !== undefined &&
		!discovered.settled &&
		!knownSupport?.models.some((entry) => entry.id === selectedModel);
	const modelSupport = useMemo(
		() =>
			knownSupport && pickUnverified && selectedModel
				? {
						...knownSupport,
						models: [
							...knownSupport.models,
							{ id: selectedModel, label: selectedModel },
						],
					}
				: knownSupport,
		[knownSupport, pickUnverified, selectedModel],
	);
	const modelForLaunch = modelSupport?.models.some(
		(entry) => entry.id === selectedModel,
	)
		? selectedModel
		: null;

	const load = useRef(discovered?.load);
	load.current = discovered?.load;
	const catalogKey = discovered?.key;
	useEffect(() => {
		if (catalogKey) load.current?.();
	}, [catalogKey]);

	const surface = modelAgents.find(
		(agent) => agent.id === selectedAgent,
	)?.surface;
	const modelEfforts = discovered?.models.find(
		(entry) => entry.id === selectedModel,
	)?.efforts;

	return {
		catalogs,
		surface,
		catalogEfforts: modelEfforts?.length
			? modelEfforts
			: defaultModelEfforts({
					presetId: selectedPresetId,
					surface,
					catalog: discovered,
					launchModel: modelForLaunch,
				}),
		defaultEffortLabel: discovered?.defaultEffort?.label,
		modelSupport,
		selectedModel,
		setSelectedModel,
		modelForLaunch,
	};
}
