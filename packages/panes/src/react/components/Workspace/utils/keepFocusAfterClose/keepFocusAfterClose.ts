import type { StoreApi } from "zustand/vanilla";
import type { WorkspaceStore } from "../../../../../core/store";

/** Call as a pane closes: if that drops focus to the body, focus the pane that is active after it. */
export function keepFocusAfterClose<TData>(
	store: StoreApi<WorkspaceStore<TData>>,
) {
	const focused = document.activeElement;
	if (!focused || focused === document.body) return;
	requestAnimationFrame(() => {
		const active = document.activeElement;
		if (active && active !== document.body) return;
		const state = store.getState();
		const paneId = state.getActiveTab()?.activePaneId;
		if (paneId) state.focusPane(paneId);
	});
}
