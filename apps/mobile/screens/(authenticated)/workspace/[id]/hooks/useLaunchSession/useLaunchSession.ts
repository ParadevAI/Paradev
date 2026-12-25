import { useLingui } from "@lingui/react/macro";
import { acpHarnessForPreset } from "@superset/chat/core";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Alert } from "react-native";
import { useSession } from "@/lib/auth/client";
import { errorCopy } from "@/lib/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { sandboxHostUrlFor } from "@/lib/sandbox-access";
import { waitForNewSessionPreferences } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import {
	useResolveAcpChatEnabled,
	userSettingsKey,
} from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import {
	agentLaunchPresetId,
	resolveAgentLaunchPreferences,
} from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import type { AgentConfigSummary } from "@/screens/(authenticated)/hooks/useHostAgentConfigs/utils/agentConfigSummary";
import {
	askHostChatSupport,
	canFallbackToTerminal,
	hostChatsWith,
	rememberedStartMode,
	terminalFallbackUnavailableMessage,
} from "@/screens/(authenticated)/utils/hostChatsWith";
import { startAgentChat } from "../../utils/startAgentChat";
import { acpChatAtLaunch } from "./utils/acpChatAtLaunch";
import { returnFailedLaunch } from "./utils/returnFailedLaunch";

export interface LaunchedSession {
	terminalId: string;
	/** A chat still starting under its launch id. */
	fresh: boolean;
}

/** Starts an agent preset, or a shell for `null`, in a workspace. Null when it did not start; the user was told why. */
export function useLaunchSession({
	workspaceId,
	hostUrl,
	hostVersion,
	hostMachineId,
	cloudId,
}: {
	workspaceId: string | null;
	hostUrl: string | null;
	hostVersion?: string | null;
	hostMachineId: string | null;
	cloudId: string | null;
}) {
	const { i18n, t } = useLingui();
	const queryClient = useQueryClient();
	const userId = useSession().data?.user.id;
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
					userSettingsKey(userId),
				),
				resolveAcpChatEnabled,
			);
			const candidateHarness = chat
				? acpHarnessForPreset(preset?.presetId)
				: undefined;
			const launchPresetId = preset ? agentLaunchPresetId(preset) : undefined;
			const prefs = preset ? await waitForNewSessionPreferences() : null;
			const modeId = prefs
				? rememberedStartMode(launchPresetId, prefs.modeByAgent)
				: undefined;
			const client = hostUrl ? getHostServiceClientByUrl(hostUrl) : null;
			const hostSupportsChat =
				candidateHarness &&
				preset &&
				(!client ||
					!hostUrl ||
					(await hostChatsWith(
						preset.id,
						askHostChatSupport(queryClient, hostUrl, client),
						{ presetId: launchPresetId, hostVersion },
					)));
			if (
				candidateHarness &&
				preset &&
				launchPresetId &&
				!hostSupportsChat &&
				!canFallbackToTerminal(launchPresetId, modeId)
			) {
				throw new Error(
					terminalFallbackUnavailableMessage({
						agentLabel: preset.label,
						presetId: launchPresetId,
						modeId,
						translate: (message) => i18n._(message),
					}),
				);
			}
			const chatHarness = hostSupportsChat ? candidateHarness : undefined;
			const launchFor = (target: AgentConfigSummary) =>
				resolveAgentLaunchPreferences({
					presetId: agentLaunchPresetId(target),
					modelByAgent: prefs?.modelByAgent ?? {},
					effortByAgent: prefs?.effortByAgent ?? {},
				});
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
					modeId,
					launch: launchFor(preset),
					boxUrl: () =>
						cloudId
							? (sandboxHostUrlFor(cloudId) ?? undefined)
							: (hostUrl ?? undefined),
					unreachable,
					onFailed: (launchId) => returnFailedLaunch(workspaceId, launchId),
				});
				launched = { terminalId, fresh: true };
			} else {
				if (!client) throw new Error(unreachable);
				const { model, effort } = launchFor(preset);
				const result = await client.agents.run.mutate({
					workspaceId,
					agent: preset.id,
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
