import { useLingui } from "@lingui/react/macro";
import { acpHarnessForPreset } from "@superset/chat/core";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces";
import { errorCopy } from "@/lib/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { sandboxHostUrlFor } from "@/lib/sandbox-access";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import {
	USER_SETTINGS_QUERY_KEY,
	useResolveAcpChatEnabled,
} from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import {
	agentLaunchPresetId,
	resolveAgentLaunchPreferences,
} from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import type { AgentConfigSummary } from "@/screens/(authenticated)/hooks/useHostAgentConfigs/utils/agentConfigSummary";
import { usePendingPromptsStore } from "../../stores/pendingPromptsStore";
import { startAgentChat } from "../../utils/startAgentChat";
import { acpChatAtLaunch } from "./utils/acpChatAtLaunch";
import { draftAfterFailedStart } from "./utils/draftAfterFailedStart";

export interface LaunchedSession {
	terminalId: string;
	/** A chat still starting under its launch id. */
	fresh: boolean;
}

/** Starts an agent preset, or a shell for `null`, in a workspace. Null when it did not start; the user was told why. */
export function useLaunchSession({
	workspaceId,
	hostUrl,
	hostMachineId,
	cloudId,
}: {
	workspaceId: string | null;
	hostUrl: string | null;
	hostMachineId: string | null;
	cloudId: string | null;
}) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	const busy = useRef(false);
	const [launchingKey, setLaunchingKey] = useState<string | null>(null);

	const launch = async (
		preset: AgentConfigSummary | null,
	): Promise<LaunchedSession | null> => {
		if (!workspaceId || busy.current) return null;
		busy.current = true;
		setLaunchingKey(preset?.presetId ?? "shell");
		const unreachable = t({
			message: "Could not reach this workspace's machine",
		});
		try {
			const chat = await acpChatAtLaunch(
				queryClient.getQueryData<{ experimentalChat: boolean }>(
					USER_SETTINGS_QUERY_KEY,
				),
				resolveAcpChatEnabled,
			);
			const chatHarness = chat
				? acpHarnessForPreset(preset?.presetId)
				: undefined;
			const client = hostUrl ? getHostServiceClientByUrl(hostUrl) : null;
			const prefs = useNewSessionPreferencesStore.getState();
			const launchFor = (config: AgentConfigSummary) =>
				resolveAgentLaunchPreferences(
					agentLaunchPresetId(config),
					prefs.modelByAgent,
					prefs.effortByAgent,
				);
			let launched: LaunchedSession;
			if (preset === null) {
				if (!client) throw new Error(unreachable);
				const created = await client.terminal.createSession.mutate({
					workspaceId,
				});
				launched = { terminalId: created.terminalId, fresh: false };
			} else if (chatHarness) {
				const terminalId = startAgentChat({
					workspaceId,
					harness: chatHarness,
					agentConfigId: preset.id,
					launch: launchFor(preset),
					boxUrl: () =>
						cloudId
							? (sandboxHostUrlFor(cloudId) ?? undefined)
							: (hostUrl ?? undefined),
					unreachable,
					onFailed: (launchId) => {
						const prompts = usePendingPromptsStore.getState();
						const creates = usePendingCloudCreatesStore.getState();
						const draft = draftAfterFailedStart(
							prompts.bySession[launchId] ?? [],
							creates.byId[workspaceId]?.draft ?? null,
						);
						prompts.clear(launchId);
						if (draft) creates.put(workspaceId, { draft });
					},
				});
				launched = { terminalId, fresh: true };
			} else {
				if (!client) throw new Error(unreachable);
				const { model, effort } = launchFor(preset);
				const result = await client.agents.run.mutate({
					workspaceId,
					agent: preset.presetId,
					prompt: "",
					model: model?.id,
					effort: effort?.id,
				});
				if (result.kind !== "terminal") {
					throw new Error(`${result.label} did not start a terminal session`);
				}
				launched = { terminalId: result.sessionId, fresh: false };
			}
			if (hostMachineId) {
				void queryClient.invalidateQueries({
					queryKey: getHostTerminalsQueryKey(hostMachineId),
				});
			}
			return launched;
		} catch (error) {
			Alert.alert(t({ message: "Could not start session" }), errorCopy(error));
			return null;
		} finally {
			busy.current = false;
			setLaunchingKey(null);
		}
	};

	return { launch, launchingKey };
}
