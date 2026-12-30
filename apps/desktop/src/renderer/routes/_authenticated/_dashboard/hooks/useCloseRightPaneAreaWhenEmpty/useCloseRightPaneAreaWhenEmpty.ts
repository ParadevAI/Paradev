import type { WorkspaceStore } from "@superset/panes";
import { useEffect } from "react";
import type { StoreApi } from "zustand/vanilla";

export function subscribePaneAreaEmptied<TData>(
	store: StoreApi<WorkspaceStore<TData>>,
	onEmptied: () => void,
): () => void {
	let hadTabs = store.getState().tabs.length > 0;
	return store.subscribe((state) => {
		const hasTabs = state.tabs.length > 0;
		if (hadTabs && !hasTabs) onEmptied();
		hadTabs = hasTabs;
	});
}

export function useCloseRightPaneAreaWhenEmpty<TData>({
	store,
	enabled,
	close,
}: {
	store: StoreApi<WorkspaceStore<TData>>;
	enabled: boolean;
	close: () => void;
}): void {
	useEffect(() => {
		if (!enabled) return;
		return subscribePaneAreaEmptied(store, close);
	}, [store, enabled, close]);
}
