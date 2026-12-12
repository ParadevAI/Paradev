import { randomUUID } from "expo-crypto";
import { getChatTransport } from "@/lib/chat";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import type { AgentLaunchPreferences } from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import {
	type StoredLaunch,
	useLastSessionTabStore,
} from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { usePendingChatLaunchStore } from "@/screens/(authenticated)/stores/pendingChatLaunchStore";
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
	launch: { model, effort },
	...target
}: LaunchTarget & {
	harness: string;
	agentConfigId: string | undefined;
	launch: Pick<AgentLaunchPreferences, "model" | "effort">;
}): string {
	const launch: StoredLaunch = {
		launchId: randomUUID(),
		commandId: randomUUID(),
		harness,
		agentConfigId,
		modelId: model?.id,
		modelLabel: model?.label ?? null,
		effortLabel: effort?.label ?? null,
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
			usePendingChatLaunchStore.getState().queue(sessionId, {
				content: [],
				modelLabel: launch.modelLabel,
				effortLabel: launch.effortLabel,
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
}
