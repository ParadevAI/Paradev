import type { Pane, WorkspaceState } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../../../types";

function isMainChat(pane: Pane<PaneViewerData> | undefined): boolean {
	if (pane?.kind !== "chat-v3") return false;
	const data = pane.data as ChatPaneData;
	return Boolean(data.sessionId) && !data.sideChat && !data.agentSession;
}

/** The active chat, else the only one in the tab on screen, else the only one open. */
export function visibleMainChat({
	tabs,
	activeTabId,
}: Pick<WorkspaceState<PaneViewerData>, "tabs" | "activeTabId">):
	| Pane<PaneViewerData>
	| undefined {
	const tab = tabs.find((entry) => entry.id === activeTabId);
	const active = tab?.activePaneId ? tab.panes[tab.activePaneId] : undefined;
	return [
		[active],
		Object.values(tab?.panes ?? {}),
		tabs.flatMap((entry) => Object.values(entry.panes)),
	]
		.map((panes) => panes.filter(isMainChat))
		.find((chats) => chats.length === 1)?.[0];
}
