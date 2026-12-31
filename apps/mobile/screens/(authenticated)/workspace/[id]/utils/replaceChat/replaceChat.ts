import {
	savedTab,
	useLastSessionTabStore,
} from "@/screens/(authenticated)/stores/lastSessionTabStore";
import { useBackgroundChatsStore } from "../../stores/backgroundChatsStore";
import { usePendingPromptsStore } from "../../stores/pendingPromptsStore";

/** A resumed chat runs under a new id: its queued prompts and the workspace's saved tab follow it. */
export function replaceChat({
	workspaceId,
	fromSessionId,
	toSessionId,
}: {
	workspaceId: string;
	fromSessionId: string;
	toSessionId: string;
}): void {
	usePendingPromptsStore.getState().move(fromSessionId, toSessionId);
	useBackgroundChatsStore.getState().replace(fromSessionId, toSessionId);
	const tabs = useLastSessionTabStore.getState();
	if (savedTab(tabs, workspaceId)?.terminalId === fromSessionId)
		tabs.setLastSessionTab(workspaceId, toSessionId, "chat");
}
