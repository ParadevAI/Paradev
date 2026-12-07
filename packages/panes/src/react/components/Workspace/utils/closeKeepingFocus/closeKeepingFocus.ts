import type { StoreApi } from "zustand/vanilla";
import type { WorkspaceStore } from "../../../../../core/store";

/** Runs a close and, when it removed the focused element, focuses the pane that is active after it. */
export function closeKeepingFocus<TData>(
	store: StoreApi<WorkspaceStore<TData>>,
	close: () => void,
) {
	const focused = document.activeElement;
	close();
	if (!(focused instanceof HTMLElement) || focused === document.body) return;
	requestAnimationFrame(() => {
		if (focused.isConnected) return;
		const state = store.getState();
		const paneId = state.getActiveTab()?.activePaneId;
		if (paneId) state.focusPane(paneId);
	});
}
