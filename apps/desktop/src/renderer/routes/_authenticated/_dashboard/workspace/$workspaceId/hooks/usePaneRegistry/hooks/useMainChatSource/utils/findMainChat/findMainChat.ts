import type { Pane, Tab, WorkspaceState } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../../../types";

type PaneState = Pick<WorkspaceState<PaneViewerData>, "tabs" | "activeTabId">;

function isMainChat(pane: Pane<PaneViewerData> | undefined): boolean {
	if (pane?.kind !== "chat-v3") return false;
	const data = pane.data as ChatPaneData;
	return Boolean(data.sessionId) && !data.sideChat && !data.agentSession;
}

function mainChatIn(tab: Tab<PaneViewerData>): Pane<PaneViewerData> | null {
	const active = tab.activePaneId ? tab.panes[tab.activePaneId] : undefined;
	return [active, ...Object.values(tab.panes)].find(isMainChat) ?? null;
}

export function visibleMainChat(state: PaneState): Pane<PaneViewerData> | null {
	const tab = state.tabs.find((entry) => entry.id === state.activeTabId);
	return tab ? mainChatIn(tab) : null;
}

/** The chat shown in the center, else the one active last, else the only one open. Never a guess between chats. */
export function findMainChat(
	states: readonly PaneState[],
	lastActiveId: string | null,
): Pane<PaneViewerData> | null {
	const shown = states[0] && visibleMainChat(states[0]);
	if (shown) return shown;
	const chats = states
		.flatMap((state) => state.tabs)
		.flatMap((tab) => Object.values(tab.panes))
		.filter(isMainChat);
	return (
		chats.find((pane) => pane.id === lastActiveId) ??
		(chats.length === 1 ? (chats[0] ?? null) : null)
	);
}
