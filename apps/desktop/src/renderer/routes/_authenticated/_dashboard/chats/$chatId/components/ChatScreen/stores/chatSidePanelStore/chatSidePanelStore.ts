import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { InfoPage } from "../../../ChatDetailsPanel";

export const DEFAULT_SIDE_PANEL_WIDTH = 400;
export const MIN_SIDE_PANEL_WIDTH = 320;
export const MAX_SIDE_PANEL_WIDTH = 720;

interface ChatSidePanelState {
	width: number;
	setWidth: (width: number) => void;
	page: InfoPage;
	setPage: (page: InfoPage) => void;
}

export const useChatSidePanelStore = create<ChatSidePanelState>()(
	persist(
		(set) => ({
			width: DEFAULT_SIDE_PANEL_WIDTH,
			setWidth: (width) =>
				set({
					width: Math.max(
						MIN_SIDE_PANEL_WIDTH,
						Math.min(MAX_SIDE_PANEL_WIDTH, Math.round(width)),
					),
				}),
			page: "home",
			setPage: (page) => set({ page }),
		}),
		{ name: "chat-side-panel", version: 1 },
	),
);
