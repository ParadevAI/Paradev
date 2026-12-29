import { createWorkspaceStore } from "@superset/panes";
import { useCallback, useEffect, useMemo } from "react";
import { useHotkey } from "renderer/hotkeys";
import { useCloseRightPaneAreaWhenEmpty } from "renderer/routes/_authenticated/_dashboard/hooks/useCloseRightPaneAreaWhenEmpty";
import { useOpenNewTabWhenRightPaneOpensEmpty } from "renderer/routes/_authenticated/_dashboard/hooks/useOpenNewTabWhenRightPaneOpensEmpty";
import { useRightPaneMode } from "renderer/routes/_authenticated/_dashboard/hooks/useRightPaneMode";
import { placeInTabs } from "renderer/routes/_authenticated/_dashboard/utils/placeInTabs";
import { useStore } from "zustand";
import { useChatSidePanelStore } from "../../stores/chatSidePanelStore";
import type { SidePaneData } from "../../types";
import {
	NEW_TAB,
	panesInFront,
	sidePane,
	sidePaneKey,
} from "../../utils/sidePanes";

export type SidePanel = ReturnType<typeof useSidePanel>;

/** The tabs beside a chat's conversation. Each chat keeps its own, and whether they are open. */
export function useSidePanel({ key, chatId }: { key: string; chatId: string }) {
	const isOpen = useChatSidePanelStore(({ chats }) => !!chats[key]?.isOpen);
	const writeOpen = useChatSidePanelStore((state) => state.setOpen);
	const writeLayout = useChatSidePanelStore((state) => state.setLayout);
	const setOpen = useCallback(
		(next: boolean) => writeOpen(key, next),
		[writeOpen, key],
	);
	const store = useMemo(
		() =>
			createWorkspaceStore<SidePaneData>({
				initialState: useChatSidePanelStore.getState().chats[key]?.layout,
				getPaneKey: sidePaneKey,
				placePane: placeInTabs,
			}),
		[key],
	);
	useEffect(
		() =>
			store.subscribe(({ version, tabs, activeTabId }, previous) => {
				if (tabs !== previous.tabs || activeTabId !== previous.activeTabId)
					writeLayout(key, { version, tabs, activeTabId });
			}),
		[store, writeLayout, key],
	);
	useCloseRightPaneAreaWhenEmpty({
		store,
		enabled: true,
		close: useCallback(() => setOpen(false), [setOpen]),
	});
	useOpenNewTabWhenRightPaneOpensEmpty({
		store,
		newTab: NEW_TAB,
		isOpen,
		enabled: true,
	});

	const { mode, toggleFullScreen } = useRightPaneMode({
		workspaceId: chatId,
		isOpen,
		setOpen,
		canExpand: true,
	});
	const toggle = useCallback(() => setOpen(!isOpen), [setOpen, isOpen]);
	useHotkey("TOGGLE_SIDEBAR", toggle);
	useHotkey("TOGGLE_RIGHT_PANE_FULL_SCREEN", toggleFullScreen);

	const openPane = useCallback(
		(data: SidePaneData) => {
			setOpen(true);
			store.getState().openPane({ pane: sidePane(data) });
		},
		[setOpen, store],
	);
	const closePanes = useCallback(
		(isClosed: (data: SidePaneData) => boolean) => {
			for (const tab of store.getState().tabs)
				for (const pane of Object.values(tab.panes))
					if (isClosed(pane.data))
						store.getState().closePane({
							tabId: tab.id,
							paneId: pane.id,
							intent: "remove",
						});
		},
		[store],
	);
	const closeFocused = useCallback(() => {
		const active = store.getState().getActivePane();
		if (active)
			store
				.getState()
				.closePane({ tabId: active.tabId, paneId: active.pane.id });
	}, [store]);

	const tabs = useStore(store, (current) => current.tabs);
	const activeTabId = useStore(store, (current) => current.activeTabId);
	const inFront = useMemo(
		() => (isOpen ? panesInFront({ tabs, activeTabId }) : []),
		[isOpen, tabs, activeTabId],
	);

	return {
		store,
		isOpen,
		setOpen,
		toggle,
		mode,
		toggleFullScreen,
		openPane,
		closePanes,
		closeFocused,
		/** What is on screen beside the conversation. */
		inFront,
	};
}
