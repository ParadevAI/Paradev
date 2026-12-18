import {
	type PaneRegistry,
	resolveTabTitle,
	type WorkspaceStore,
} from "@superset/panes";
import type { JevTab } from "main/lib/jev/jev-types";
import type { StoreApi } from "zustand";
import type { PaneViewerData } from "../../../../types";

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

function describeArea(
	store: PaneStore,
	area: JevTab["area"],
	paneRegistry: PaneRegistry<PaneViewerData>,
	numberedTitle: (number: number) => string,
): JevTab[] {
	const { tabs } = store.getState();
	return tabs.map((tab) => ({
		id: tab.id,
		title: resolveTabTitle(tab, tabs, paneRegistry, numberedTitle),
		area,
		activePaneId: tab.activePaneId,
		panes: Object.values(tab.panes).map((pane) => ({
			id: pane.id,
			kind: pane.kind,
		})),
	}));
}

/** The open tabs as the user sees them, titles included. */
export function describeJevLayout({
	store,
	rightStore,
	paneRegistry,
	numberedTitle,
}: {
	store: PaneStore;
	rightStore: PaneStore;
	paneRegistry: PaneRegistry<PaneViewerData>;
	numberedTitle: (number: number) => string;
}): JevTab[] {
	return [
		...describeArea(store, "main", paneRegistry, numberedTitle),
		...describeArea(rightStore, "sidebar", paneRegistry, numberedTitle),
	];
}
