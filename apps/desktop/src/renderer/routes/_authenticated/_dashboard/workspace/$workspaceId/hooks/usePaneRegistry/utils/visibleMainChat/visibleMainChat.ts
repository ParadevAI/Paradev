import type { Pane, WorkspaceState } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../types";

function isMainChat(pane: Pane<PaneViewerData> | undefined): boolean {
	if (pane?.kind !== "chat-v3") return false;
	const data = pane.data as ChatPaneData;
	return Boolean(data.sessionId) && !data.sideChat && !data.agentSession;
}

/** The chat in the tab on screen, else the only chat open. Never a guess between chats. */
export function visibleMainChat({
	tabs,
	activeTabId,
}: Pick<WorkspaceState<PaneViewerData>, "tabs" | "activeTabId">):
	| Pane<PaneViewerData>
	| undefined {
	const tab = tabs.find((entry) => entry.id === activeTabId);
	const active = tab?.activePaneId ? tab.panes[tab.activePaneId] : undefined;
	const shown = [active, ...Object.values(tab?.panes ?? {})].find(isMainChat);
	if (shown) return shown;
	const chats = tabs
		.flatMap((entry) => Object.values(entry.panes))
		.filter(isMainChat);
	return chats.length === 1 ? chats[0] : undefined;
}
