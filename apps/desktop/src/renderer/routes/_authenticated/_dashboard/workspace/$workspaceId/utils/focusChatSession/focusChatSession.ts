import type { SideChat } from "@superset/chat/protocol";
import type { WorkspaceStore } from "@superset/panes";
import type { StoreApi } from "zustand/vanilla";
import type { ChatPaneData, PaneViewerData } from "../../types";
import { reopenChatSession } from "../closedChatSessions";
import { removePendingChatStop } from "../pendingChatStops";

export interface ChatSessionTarget {
	sessionId: string | null;
	presetId: string;
	harnessSessionId?: string;
	terminalId?: string;
	title?: string;
	sideChat?: SideChat | null;
}

export function focusChatSession({
	store,
	linkedStores = [],
	session,
}: {
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	linkedStores?: readonly StoreApi<WorkspaceStore<PaneViewerData>>[];
	session: ChatSessionTarget;
}): "focused" | "added" {
	if (session.sessionId) {
		reopenChatSession(session.sessionId);
		removePendingChatStop(session.sessionId);
	}
	for (const paneStore of [store, ...linkedStores]) {
		for (const tab of paneStore.getState().tabs) {
			const pane = Object.values(tab.panes).find((pane) => {
				if (pane.kind !== "chat-v3") return false;
				const data = pane.data as ChatPaneData;
				return (
					(session.sessionId !== null &&
						data.sessionId === session.sessionId) ||
					(data.agent?.id === session.presetId &&
						session.harnessSessionId !== undefined &&
						data.agent?.sessionId === session.harnessSessionId)
				);
			});
			if (pane) {
				paneStore.getState().focusPane(pane.id);
				return "focused";
			}
		}
	}
	addChatTab({ store, session });
	return "added";
}

export function addChatTab({
	store,
	session,
	focus = true,
}: {
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	session: ChatSessionTarget;
	focus?: boolean;
}): void {
	store.getState().addTab({
		focus,
		panes: [
			{
				kind: "chat-v3",
				data: {
					terminalId: session.terminalId ?? crypto.randomUUID(),
					sessionId: session.sessionId,
					agent: {
						id: session.presetId,
						...(session.harnessSessionId
							? { sessionId: session.harnessSessionId }
							: {}),
					},
					...(session.sideChat
						? {
								sideChat: session.sideChat,
								chatModeId: session.sideChat.modeId,
							}
						: {}),
					...(session.title && !session.sideChat
						? { chatTitle: session.title }
						: {}),
				} satisfies ChatPaneData,
			},
		],
	});
}
