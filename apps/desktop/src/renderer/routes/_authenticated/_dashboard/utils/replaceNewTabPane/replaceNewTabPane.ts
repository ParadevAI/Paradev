import type {
	CreatePaneInput,
	GetPaneKey,
	WorkspaceStore,
} from "@superset/panes";
import type { StoreApi } from "zustand/vanilla";

export function replaceNewTabPane<TData>(
	store: StoreApi<WorkspaceStore<TData>>,
	target: { tabId: string; paneId: string },
	pane: CreatePaneInput<TData>,
	getPaneKey: GetPaneKey<TData>,
): boolean {
	const state = store.getState();
	const key = getPaneKey(pane);
	const open = key ? state.findPaneByKey(key) : null;
	if (open) {
		state.setPaneData({ paneId: open.pane.id, data: pane.data });
		state.focusPane(open.pane.id);
		return true;
	}
	if (state.getPane(target.paneId)?.tabId !== target.tabId) return false;
	// A header click pins a pane, and replacePane skips pinned panes.
	state.setPanePinned({ paneId: target.paneId, pinned: false });
	state.replacePane({ ...target, newPane: pane });
	const opened = state.getActivePane(target.tabId);
	if (opened) state.focusPane(opened.pane.id);
	return true;
}
