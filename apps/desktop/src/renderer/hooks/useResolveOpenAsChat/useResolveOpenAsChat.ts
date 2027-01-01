import { useLingui } from "@lingui/react/macro";
import { acpHarnessForPreset, hostAgentLaunch } from "@superset/chat/core";
import { useCallback } from "react";
import { useResolveAcpChatEnabled } from "renderer/hooks/useAcpChatEnabled";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

interface AgentPresetSource {
	launchPresetId?: string | null;
	presetId?: string | null;
	iconId?: string | null;
}

/** The preset an agent choice runs; agent ids are per-user config ids. */
export function agentLaunchPreset(agent: AgentPresetSource): string | null {
	return agent.launchPresetId ?? agent.presetId ?? agent.iconId ?? null;
}

/** A new agent opens in chat when its preset has a chat harness and the user opens agents in chat. */
export async function opensInChat(
	presetId: string | null | undefined,
	isChatEnabled: () => Promise<boolean>,
): Promise<boolean> {
	if (!acpHarnessForPreset(presetId)) return false;
	return isChatEnabled();
}

export function useResolveOpenAsChat(): (
	presetId: string | null | undefined,
	hostUrl?: string | null,
) => Promise<boolean> {
	const { t } = useLingui();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	return useCallback(
		async (presetId, hostUrl) => {
			const chat = await opensInChat(presetId, resolveAcpChatEnabled);
			if (chat && hostUrl) {
				await hostAgentLaunch(
					{ presetId, chat },
					(input) =>
						getHostServiceClientByUrl(hostUrl).sessions.capabilities.query(
							input,
						),
					t({ message: "This host needs an update" }),
				);
			}
			return chat;
		},
		[resolveAcpChatEnabled, t],
	);
}
