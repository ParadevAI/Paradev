import {
	type PaneRegistry,
	resolveTabTitle,
	type WorkspaceStore,
} from "@superset/panes";
import type { JevTab } from "main/lib/jev/jev-types";
import type { StoreApi } from "zustand";
import type {
	ChatPaneData,
	PaneViewerData,
	TerminalPaneData,
} from "../../../../types";

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

function describeArea(
	store: PaneStore,
	area: JevTab["area"],
	paneRegistry: PaneRegistry<PaneViewerData>,
	numberedTitle: (number: number) => string,
	agentOf: (terminalId: string) => string | undefined,
): JevTab[] {
	const { tabs } = store.getState();
	return tabs.map((tab) => ({
		id: tab.id,
		title: resolveTabTitle(tab, tabs, paneRegistry, numberedTitle),
		area,
		createdAt: tab.createdAt,
		activePaneId: tab.activePaneId,
		panes: Object.values(tab.panes).map((pane) => ({
			id: pane.id,
			kind: pane.kind,
			agent:
				pane.kind === "terminal"
					? agentOf((pane.data as TerminalPaneData).terminalId)
					: pane.kind === "chat-v3"
						? (pane.data as ChatPaneData).agent?.id
						: undefined,
		})),
	}));
}

/** The open tabs as the user sees them, titles included. */
export function describeJevLayout({
	store,
	rightStore,
	paneRegistry,
	numberedTitle,
	agentOf,
}: {
	store: PaneStore;
	rightStore: PaneStore;
	paneRegistry: PaneRegistry<PaneViewerData>;
	numberedTitle: (number: number) => string;
	agentOf: (terminalId: string) => string | undefined;
}): JevTab[] {
	return [
		...describeArea(store, "main", paneRegistry, numberedTitle, agentOf),
		...describeArea(
			rightStore,
			"sidebar",
			paneRegistry,
			numberedTitle,
			agentOf,
		),
	];
}
