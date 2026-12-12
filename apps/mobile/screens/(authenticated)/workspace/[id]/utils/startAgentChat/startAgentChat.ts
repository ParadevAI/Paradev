import { randomUUID } from "expo-crypto";
import { getChatTransport } from "@/lib/chat";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import type { AgentLaunchPreferences } from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useLastSessionTabStore } from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { usePendingChatLaunchStore } from "@/screens/(authenticated)/stores/pendingChatLaunchStore";
import { usePendingPromptsStore } from "../../stores/pendingPromptsStore";
import { startChat } from "../chatStarts";
import { openDesktopChatTab } from "../openDesktopChatTab";

/** Starts a chat under a new launch id once the box answers, with the agent's remembered model and effort; returns the launch id. The screen that opens it saves it as the tab. */
export function startAgentChat({
	workspaceId,
	harness,
	agentConfigId,
	launch: { model, effort },
	boxUrl,
	unreachable,
	onFailed,
}: {
	workspaceId: string;
	harness: string;
	agentConfigId: string | undefined;
	launch: Pick<AgentLaunchPreferences, "model" | "effort">;
	boxUrl: () => string | undefined;
	unreachable: string;
	onFailed?: (launchId: string) => void;
}): string {
	const commandId = randomUUID();
	const launchId = randomUUID();
	const tabs = useLastSessionTabStore.getState();
	void startChat(launchId, () => {
		const url = boxUrl();
		if (!url) return Promise.reject(new Error(unreachable));
		return getChatTransport(url)
			.createSession({
				commandId,
				workspaceId,
				harness,
				agentConfigId,
				modelId: model?.id,
				terminalId: launchId,
			})
			.then((created) => created.sessionId);
	}).then(
		(sessionId) => {
			tabs.launchSettled(workspaceId, launchId, sessionId);
			usePendingPromptsStore.getState().move(launchId, sessionId);
			usePendingChatLaunchStore.getState().queue(sessionId, {
				content: [],
				modelLabel: model?.label ?? null,
				effortLabel: effort?.label ?? null,
			});
			const url = boxUrl();
			if (url)
				openDesktopChatTab(
					getHostServiceClientByUrl(url),
					workspaceId,
					sessionId,
				);
		},
		() => {
			tabs.launchSettled(workspaceId, launchId, null);
			onFailed?.(launchId);
		},
	);
	return launchId;
}
