import type { Pane, WorkspaceStore } from "@superset/panes";
import type { StoreApi } from "zustand/vanilla";
import type { PaneViewerData } from "../../../../../../types";
import { findMainChat, visibleMainChat } from "../findMainChat";

export type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

export interface MainChatSource {
	subscribe: (listener: () => void) => () => void;
	getSnapshot: () => Pane<PaneViewerData> | null;
}

/** `stores` has the center area first. Call `track` to follow which chat is active. */
export function createMainChatTracker(
	stores: readonly PaneStore[],
): MainChatSource & { track: () => () => void } {
	let lastActiveId: string | null = null;
	const subscribeAll = (
		onChange: Parameters<PaneStore["subscribe"]>[0],
	): (() => void) => {
		const unsubscribes = stores.map((store) => store.subscribe(onChange));
		return () => {
			for (const unsubscribe of unsubscribes) unsubscribe();
		};
	};
	return {
		track: () => {
			const shown = stores
				.map((store) => visibleMainChat(store.getState()))
				.find((pane) => pane !== null);
			lastActiveId = shown?.id ?? null;
			return subscribeAll((state, previous) => {
				const active = visibleMainChat(state)?.id;
				if (active && active !== visibleMainChat(previous)?.id)
					lastActiveId = active;
			});
		},
		subscribe: (listener) => subscribeAll(listener),
		getSnapshot: () =>
			findMainChat(
				stores.map((store) => store.getState()),
				lastActiveId,
			),
	};
}
