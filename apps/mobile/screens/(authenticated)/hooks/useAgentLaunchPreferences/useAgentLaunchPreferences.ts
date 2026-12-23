import { acpHarnessForPreset } from "@superset/chat/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useAcpChatEnabled } from "../useAcpChatEnabled";
import {
	type AgentLaunchPreferences,
	resolveAgentLaunchPreferences,
} from "./utils/resolveAgentLaunchPreferences";

export type { AgentLaunchPreferences };
export { resolveAgentLaunchPreferences };

/**
 * The catalog key for an agent config: its preset, except that a config whose
 * executable is OMP launches with OMP's options — the same resolution the host
 * applies before validating a launch.
 */
export function agentLaunchPresetId(config: {
	presetId: string;
	launchPresetId?: string;
}): string {
	return config.launchPresetId ?? config.presetId;
}

type LaunchSurface = "chat" | "terminal";

interface LaunchConfig {
	id: string;
	presetId: string;
	launchPresetId?: string;
}

function agentModelCatalogQuery(target: {
	hostUrl: string | null | undefined;
	agent: string;
	projectId?: string;
	surface: LaunchSurface;
}) {
	return {
		queryKey: [
			"agent-model-catalog",
			target.hostUrl,
			target.agent,
			target.projectId || undefined,
			target.surface,
		],
		queryFn: () =>
			getHostServiceClientByUrl(target.hostUrl as string).agents.models.query({
				agent: target.agent,
				surface: target.surface,
				projectId: target.projectId || undefined,
			}),
		staleTime: 60_000,
		gcTime: 5 * 60_000,
		retry: false,
	};
}

/** The model and effort a launch of this agent sends now. */
export function currentAgentLaunchPreferences(
	config: LaunchConfig,
): AgentLaunchPreferences {
	const { modelByAgent, effortByAgent } =
		useNewSessionPreferencesStore.getState();
	return resolveAgentLaunchPreferences({
		presetId: agentLaunchPresetId(config),
		modelByAgent,
		effortByAgent,
	});
}

/** "Opus · High": the model and effort a launch sends; null when it sends neither. */
export function describeAgentLaunchPreferences({
	model,
	effort,
}: AgentLaunchPreferences): string | null {
	const parts = [model?.label, effort?.label].filter((label): label is string =>
		Boolean(label),
	);
	return parts.length > 0 ? parts.join(" · ") : null;
}

export function useAgentLaunchPreferences(
	presetId: string | null,
	target?: {
		hostUrl?: string | null;
		projectId?: string;
		/** Ask the host only when a remembered pick needs its label. */
		onlyForPick?: boolean;
		agent?: string;
		surface?: "chat" | "terminal";
	},
): AgentLaunchPreferences {
	const chatEnabled = useAcpChatEnabled();
	const surface =
		target?.surface ??
		(chatEnabled && acpHarnessForPreset(presetId ?? undefined)
			? "chat"
			: "terminal");
	const modelByAgent = useNewSessionPreferencesStore(
		(state) => state.modelByAgent,
	);
	const effortByAgent = useNewSessionPreferencesStore(
		(state) => state.effortByAgent,
	);
	const hasPick = Boolean(presetId && modelByAgent[presetId]);
	const catalog = useQuery({
		...agentModelCatalogQuery({
			hostUrl: target?.hostUrl,
			agent: target?.agent ?? presetId ?? "",
			projectId: target?.projectId,
			surface,
		}),
		enabled:
			(!target?.onlyForPick || hasPick) && !!target?.hostUrl && !!presetId,
	});
	const reported = catalog.data;
	return useMemo(
		() =>
			resolveAgentLaunchPreferences({
				presetId,
				modelByAgent,
				effortByAgent,
				catalog: reported,
			}),
		[presetId, modelByAgent, effortByAgent, reported],
	);
}

/** Describes what each agent launches with, by config id. */
export function useAgentLaunchDescriptions(
	configs: readonly LaunchConfig[] | undefined,
): Map<string, string> {
	const modelByAgent = useNewSessionPreferencesStore(
		(state) => state.modelByAgent,
	);
	const effortByAgent = useNewSessionPreferencesStore(
		(state) => state.effortByAgent,
	);
	return useMemo(() => {
		const descriptions = new Map<string, string>();
		for (const config of configs ?? []) {
			const description = describeAgentLaunchPreferences(
				resolveAgentLaunchPreferences({
					presetId: agentLaunchPresetId(config),
					modelByAgent,
					effortByAgent,
				}),
			);
			if (description) descriptions.set(config.id, description);
		}
		return descriptions;
	}, [configs, modelByAgent, effortByAgent]);
}
