import { acpHarnessForPreset } from "@superset/chat/core";
import { resolveAgentLaunchPresetId } from "@superset/shared/agent-models";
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
	command?: string;
}): string {
	return config.command
		? resolveAgentLaunchPresetId(config.presetId, config.command)
		: config.presetId;
}

/** The preferences for the row a send resolved, read at send time: the row can differ from the one the render saw. */
export function agentLaunchPreferencesFor(
	config: { presetId: string; command?: string } | undefined,
	fallbackPresetId: string,
): AgentLaunchPreferences {
	const { modelByAgent, effortByAgent } =
		useNewSessionPreferencesStore.getState();
	return resolveAgentLaunchPreferences(
		config ? agentLaunchPresetId(config) : fallbackPresetId,
		modelByAgent,
		effortByAgent,
	);
}

/** "Opus · High" — what a launch adds to the agent's default; null for nothing. */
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
		queryKey: [
			"agent-model-catalog",
			target?.hostUrl,
			target?.agent ?? presetId,
			target?.projectId || undefined,
			surface,
		],
		queryFn: () =>
			getHostServiceClientByUrl(target?.hostUrl as string).agents.models.query({
				agent: target?.agent ?? presetId ?? "",
				surface: surface,
				projectId: target?.projectId || undefined,
			}),
		enabled:
			(!target?.onlyForPick || hasPick) && !!target?.hostUrl && !!presetId,
		staleTime: 60_000,
		gcTime: 5 * 60_000,
		retry: false,
	});
	const discoveredModels = catalog.data?.models;
	const settled = catalog.isFetched;
	const defaultModelLabel = catalog.data?.defaultModel?.label;
	const defaultEffortLabel = catalog.data?.defaultEffort?.label;
	return useMemo(
		() => ({
			...resolveAgentLaunchPreferences(
				presetId,
				modelByAgent,
				effortByAgent,
				discoveredModels,
				settled,
			),
			defaultModelLabel,
			defaultEffortLabel,
		}),
		[
			presetId,
			modelByAgent,
			effortByAgent,
			discoveredModels,
			settled,
			defaultModelLabel,
			defaultEffortLabel,
		],
	);
}
