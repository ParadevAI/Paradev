import type { CreatePaneInput, WorkspaceStore } from "@superset/panes";
import { useLayoutEffect } from "react";
import type { StoreApi } from "zustand/vanilla";

export function useOpenNewTabWhenRightPaneOpensEmpty<TData>({
	store,
	newTab,
	isOpen,
	enabled,
}: {
	store: StoreApi<WorkspaceStore<TData>>;
	/** Must not change between renders. */
	newTab: CreatePaneInput<TData>;
	isOpen: boolean;
	enabled: boolean;
}): void {
	// Tab count is read, not subscribed: closing the last tab must close the pane, not refill it.
	useLayoutEffect(() => {
		if (!enabled || !isOpen) return;
		const state = store.getState();
		if (state.tabs.length === 0) state.addTab({ panes: [newTab] });
	}, [store, newTab, isOpen, enabled]);
}
