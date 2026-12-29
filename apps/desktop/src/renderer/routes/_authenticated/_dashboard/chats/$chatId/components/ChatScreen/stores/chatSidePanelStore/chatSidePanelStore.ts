import type { WorkspaceState } from "@superset/panes";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SidePaneData } from "../../types";

export const DEFAULT_SIDE_PANEL_WIDTH = 400;
export const MIN_SIDE_PANEL_WIDTH = 320;
const MAX_CHATS = 50;

type SideLayout = WorkspaceState<SidePaneData>;

interface ChatSide {
	isOpen: boolean;
	layout: SideLayout;
}

const EMPTY: ChatSide = {
	isOpen: false,
	layout: { version: 1, tabs: [], activeTabId: null },
};

interface ChatSidePanelState {
	width: number;
	setWidth: (width: number) => void;
	/** The tabs beside each chat, by `chatTabsKey`; the chat that changed last is last. */
	chats: Record<string, ChatSide>;
	setOpen: (key: string, isOpen: boolean) => void;
	setLayout: (key: string, layout: SideLayout) => void;
}

function withChat(
	chats: Record<string, ChatSide>,
	key: string,
	patch: Partial<ChatSide>,
): Record<string, ChatSide> {
	const { [key]: side = EMPTY, ...others } = chats;
	return Object.fromEntries(
		[...Object.entries(others), [key, { ...side, ...patch }] as const].slice(
			-MAX_CHATS,
		),
	);
}

/** A message is only held while the app runs, so its tab does not come back. */
function withoutMessages({ layout, ...side }: ChatSide): ChatSide {
	const tabs = layout.tabs.filter((tab) =>
		Object.values(tab.panes).every(({ kind }) => kind !== "message"),
	);
	const activeTabId = tabs.some(({ id }) => id === layout.activeTabId)
		? layout.activeTabId
		: (tabs.at(-1)?.id ?? null);
	return { ...side, layout: { ...layout, tabs, activeTabId } };
}

export const useChatSidePanelStore = create<ChatSidePanelState>()(
	persist(
		(set) => ({
			width: DEFAULT_SIDE_PANEL_WIDTH,
			setWidth: (width) =>
				set({ width: Math.max(MIN_SIDE_PANEL_WIDTH, Math.round(width)) }),
			chats: {},
			setOpen: (key, isOpen) =>
				set(({ chats }) => ({ chats: withChat(chats, key, { isOpen }) })),
			setLayout: (key, layout) =>
				set(({ chats }) => ({ chats: withChat(chats, key, { layout }) })),
		}),
		{
			name: "chat-side-panel",
			version: 1,
			partialize: ({ width, chats }) => ({
				width,
				chats: Object.fromEntries(
					Object.entries(chats).map(([key, side]) => [
						key,
						withoutMessages(side),
					]),
				),
			}),
		},
	),
);
