import type { ItemBodiesStatus } from "@superset/chat/core";
import { create } from "zustand";
import type { ChatRow } from "../../utils/chatRows";

/** How the chat on screen reads the tool bodies its rows leave out. */
export interface ActivityBodies {
	request: (itemIds: readonly string[]) => void;
	status?: ItemBodiesStatus;
	retry?: () => void;
}

interface ChatActivityStore {
	openKey: string | null;
	rows: ChatRow[];
	texts: Record<string, string>;
	bodies: ActivityBodies | null;
	open: (key: string, rows: ChatRow[], texts: Record<string, string>) => void;
	publish: (rows: ChatRow[], texts: Record<string, string>) => void;
	setBodies: (bodies: ActivityBodies | null) => void;
	close: () => void;
}

export const useChatActivityStore = create<ChatActivityStore>()((set) => ({
	openKey: null,
	rows: [],
	texts: {},
	bodies: null,
	open: (key, rows, texts) => set({ openKey: key, rows, texts }),
	publish: (rows, texts) => set({ rows, texts }),
	setBodies: (bodies) => set({ bodies }),
	close: () => set({ openKey: null, rows: [], texts: {} }),
}));
