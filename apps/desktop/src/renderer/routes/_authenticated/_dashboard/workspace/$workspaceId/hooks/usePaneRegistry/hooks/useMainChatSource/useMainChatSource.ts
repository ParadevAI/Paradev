import type { Pane, WorkspaceStore } from "@superset/panes";
import { useEffect, useMemo, useRef } from "react";
import type { StoreApi } from "zustand/vanilla";
import type { PaneViewerData } from "../../../../types";
import { findMainChat, visibleMainChat } from "./utils/findMainChat";

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

export interface MainChatSource {
	subscribe: (listener: () => void) => () => void;
	getSnapshot: () => Pane<PaneViewerData> | null;
}

/** Follows the chat that a side chat copies when it is opened from outside a chat. */
export function useMainChatSource(
	store: PaneStore,
	linkedStores?: readonly PaneStore[],
): MainChatSource {
	const lastActiveId = useRef<string | null>(null);
	const stores = useMemo(
		() => [store, ...(linkedStores ?? [])],
		[store, linkedStores],
	);

	useEffect(() => {
		const unsubscribes = stores.map((paneStore) =>
			paneStore.subscribe((state, previous) => {
				const active = visibleMainChat(state)?.id;
				if (active && active !== visibleMainChat(previous)?.id)
					lastActiveId.current = active;
			}),
		);
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe();
		};
	}, [stores]);

	return useMemo(
		() => ({
			subscribe: (listener) => {
				const unsubscribes = stores.map((paneStore) =>
					paneStore.subscribe(listener),
				);
				return () => {
					for (const unsubscribe of unsubscribes) unsubscribe();
				};
			},
			getSnapshot: () =>
				findMainChat(
					stores.map((paneStore) => paneStore.getState()),
					lastActiveId.current,
				),
		}),
		[stores],
	);
}
