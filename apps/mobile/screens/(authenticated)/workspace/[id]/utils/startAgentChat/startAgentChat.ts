import { randomUUID } from "expo-crypto";
import { getChatTransport } from "@/lib/chat";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import type { AgentLaunchPreferences } from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import {
	type StoredLaunch,
	useLastSessionTabStore,
} from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { useBackgroundChatsStore } from "../../stores/backgroundChatsStore";
import { usePendingPromptsStore } from "../../stores/pendingPromptsStore";
import { startChat } from "../chatStarts";
import { openDesktopChatTab } from "../openDesktopChatTab";

interface LaunchTarget {
	workspaceId: string;
	boxUrl: () => string | undefined;
	unreachable: string;
	onFailed?: (launchId: string) => void;
}

/** Starts a chat under a new launch id once the box answers, with the agent's remembered model and effort; returns the launch id. */
export function startAgentChat({
	harness,
	agentConfigId,
	launch: { launchModel, launchEffort },
	...target
}: LaunchTarget & {
	harness: string;
	agentConfigId: string | undefined;
	launch: Pick<AgentLaunchPreferences, "launchModel" | "launchEffort">;
}): string {
	const launch: StoredLaunch = {
		launchId: randomUUID(),
		commandId: randomUUID(),
		harness,
		agentConfigId,
		modelId: launchModel ?? undefined,
		effortId: launchEffort ?? undefined,
		startedAt: Date.now(),
	};
	startStoredLaunch(launch, target);
	return launch.launchId;
}

/** Starts a saved launch's chat; the screen that opens it saves it as the tab. A launch left mid-start runs again under the same ids, as desktop's pane creates its chat again. */
export function startStoredLaunch(
	launch: StoredLaunch,
	{ workspaceId, boxUrl, unreachable, onFailed }: LaunchTarget,
): void {
	const { launchId } = launch;
	const tabs = useLastSessionTabStore.getState();
	void startChat(
		launchId,
		() => {
			const url = boxUrl();
			if (!url) return Promise.reject(new Error(unreachable));
			return getChatTransport(url)
				.createSession({
					commandId: launch.commandId,
					workspaceId,
					harness: launch.harness,
					agentConfigId: launch.agentConfigId,
					modelId: launch.modelId,
					effortId: launch.effortId,
					terminalId: launchId,
					reuseLaunchChat: true,
				})
				.then((created) => created.sessionId);
		},
		{ startedAt: launch.startedAt, launch },
	).then(
		(sessionId) => {
			tabs.launchSettled(workspaceId, launchId, sessionId);
			usePendingPromptsStore.getState().move(launchId, sessionId);
			useBackgroundChatsStore.getState().replace(launchId, sessionId);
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
}
