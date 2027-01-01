import { msg } from "@lingui/core/macro";
import { hostAgentLaunch } from "@superset/chat/core";
import { i18n } from "@superset/i18n";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { errorCopy } from "@/lib/errors";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import {
	agentLaunchPresetId,
	useAgentLaunchPreferences,
} from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import type { PullRequestDetail } from "../../../../utils/pullRequest";
import { agentPrompt } from "../../utils/agentPrompt";
import type { AgentActionId } from "../../utils/pullRequestState";

/**
 * The "… with Agent" buttons: one tap starts a fresh agent session in this
 * workspace with the instruction already sent — there is no edit step — and
 * lands on its tab to watch it work. The agent is whichever one the composer
 * last used, with the model and effort remembered for it.
 */
export function useAskAgent({ workspaceId }: { workspaceId: string | null }) {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { workspace, host } = useWorkspaceHost(workspaceId);
	const agentId = useNewSessionPreferencesStore((state) => state.agentId);
	const hostUrl = host
		? hostServiceUrl(host.organizationId, host.machineId)
		: null;
	const agentConfigs = useHostAgentConfigs({
		machineId: host?.machineId ?? null,
		hostUrl,
	});
	const agentConfig = agentConfigs.data?.find(
		(config) => config.presetId === agentId,
	);
	// The preset id stands in until the configs answer (see NewChatWidget).
	const launch = useAgentLaunchPreferences(
		agentConfig ? agentLaunchPresetId(agentConfig) : agentId,
		{ hostUrl, onlyForPick: true, agent: agentConfig?.id, surface: "terminal" },
	);
	const [busyAction, setBusyAction] = useState<AgentActionId | null>(null);

	const mutation = useMutation({
		networkMode: "always" as const,
		mutationFn: async (prompt: string) => {
			if (!workspace || !host) throw new Error("Workspace is not available");
			const hostUrl = hostServiceUrl(host.organizationId, host.machineId);
			const client = getHostServiceClientByUrl(hostUrl);
			const { model, effort } = await hostAgentLaunch(
				{
					presetId: agentId,
					chat: false,
					model: launch.launchModel,
					effort: launch.launchEffort,
				},
				client.sessions.capabilities.query,
				i18n._(msg({ message: "This host needs an update" })),
			);
			const result = await client.agents.run.mutate({
				workspaceId: workspace.id,
				agent: agentId,
				prompt,
				model,
				effort,
			});
			if (result.kind !== "terminal") {
				throw new Error(`${result.label} did not start a terminal session`);
			}
			return { terminalId: result.sessionId, machineId: host.machineId };
		},
		onSuccess: ({ terminalId, machineId }) => {
			void queryClient.invalidateQueries({
				queryKey: getHostTerminalsQueryKey(machineId),
			});
			router.dismissTo(
				`/(authenticated)/workspace/${workspaceId}?tab=${terminalId}`,
			);
		},
		onError: (error: Error) => {
			Alert.alert(
				i18n._(
					msg({
						message: "Could not start agent",
					}),
				),
				errorCopy(error),
			);
		},
	});

	const ask = (action: AgentActionId, detail: PullRequestDetail) => {
		if (busyAction !== null) return;
		setBusyAction(action);
		mutation.mutate(agentPrompt(action, detail), {
			onSettled: () => setBusyAction(null),
		});
	};

	return { ask, busyAction };
}
