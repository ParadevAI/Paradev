import { acpHarnessForPreset } from "@superset/chat/core";
import { type QueryClient, useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useAcpChatEnabled } from "../useAcpChatEnabled";
import {
	type AgentLaunchPreferences,
	effortAwaitingHost,
	resolveAgentLaunchPreferences,
	resolveHostLaunchPreferences,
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

/** The remembered model and effort for a launch on this host. */
export function fetchAgentLaunchPreferences(
	queryClient: QueryClient,
	config: LaunchConfig,
	target: { hostUrl: string | null; surface: LaunchSurface },
): Promise<AgentLaunchPreferences> {
	const { modelByAgent, effortByAgent } =
		useNewSessionPreferencesStore.getState();
	return resolveHostLaunchPreferences(
		{
			presetId: agentLaunchPresetId(config),
			modelByAgent,
			effortByAgent,
			surface: target.surface,
		},
		async () => {
			if (!target.hostUrl) return undefined;
			const catalog = await queryClient.fetchQuery(
				agentModelCatalogQuery({ ...target, agent: config.id }),
			);
			return catalog.models;
		},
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
		...agentModelCatalogQuery({
			hostUrl: target?.hostUrl,
			agent: target?.agent ?? presetId ?? "",
			projectId: target?.projectId,
			surface,
		}),
		enabled:
			(!target?.onlyForPick || hasPick) && !!target?.hostUrl && !!presetId,
	});
	const discoveredModels = catalog.data?.models;
	const settled = catalog.isFetched;
	const defaultModelLabel = catalog.data?.defaultModel?.label;
	const defaultEffortLabel = catalog.data?.defaultEffort?.label;
	return useMemo(
		() => ({
			...resolveAgentLaunchPreferences({
				presetId,
				modelByAgent,
				effortByAgent,
				surface,
				discoveredModels,
				settled,
			}),
			defaultModelLabel,
			defaultEffortLabel,
		}),
		[
			presetId,
			modelByAgent,
			effortByAgent,
			discoveredModels,
			settled,
			surface,
			defaultModelLabel,
			defaultEffortLabel,
		],
	);
}

/** Describes what each agent launches with on this host, by config id. */
export function useAgentLaunchDescriptions(
	configs: readonly LaunchConfig[] | undefined,
	hostUrl: string | null,
): Map<string, string> {
	const chatEnabled = useAcpChatEnabled();
	const modelByAgent = useNewSessionPreferencesStore(
		(state) => state.modelByAgent,
	);
	const effortByAgent = useNewSessionPreferencesStore(
		(state) => state.effortByAgent,
	);
	const launches = useMemo(
		() =>
			(configs ?? []).map((config) => ({
				id: config.id,
				saved: {
					presetId: agentLaunchPresetId(config),
					modelByAgent,
					effortByAgent,
					surface:
						chatEnabled && acpHarnessForPreset(config.presetId)
							? ("chat" as const)
							: ("terminal" as const),
				},
			})),
		[configs, modelByAgent, effortByAgent, chatEnabled],
	);
	const catalogs = useQueries({
		queries: launches.map(({ id, saved }) => ({
			...agentModelCatalogQuery({
				hostUrl,
				agent: id,
				surface: saved.surface,
			}),
			enabled: !!hostUrl && !!effortAwaitingHost(saved),
		})),
		combine: (results) => results.map((result) => result.data?.models),
	});
	return useMemo(() => {
		const descriptions = new Map<string, string>();
		launches.forEach(({ id, saved }, index) => {
			const discoveredModels = effortAwaitingHost(saved)
				? catalogs[index]
				: undefined;
			const description = describeAgentLaunchPreferences(
				resolveAgentLaunchPreferences({
					...saved,
					discoveredModels,
					settled: discoveredModels !== undefined,
				}),
			);
			if (description) descriptions.set(id, description);
		});
		return descriptions;
	}, [launches, catalogs]);
}
