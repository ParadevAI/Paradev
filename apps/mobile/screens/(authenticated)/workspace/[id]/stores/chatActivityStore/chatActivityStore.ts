import { create } from "zustand";
import type { ChatRow } from "../../utils/chatRows";

export type RequestItemBodies = (itemIds: readonly string[]) => void;

interface ChatActivityStore {
	openKey: string | null;
	rows: ChatRow[];
	texts: Record<string, string>;
	/** Loads tool output the transcript left out; null for a stored copy. */
	requestItemBodies: RequestItemBodies | null;
	open: (
		key: string,
		rows: ChatRow[],
		texts: Record<string, string>,
		requestItemBodies: RequestItemBodies | null,
	) => void;
	publish: (
		rows: ChatRow[],
		texts: Record<string, string>,
		requestItemBodies: RequestItemBodies | null,
	) => void;
	close: () => void;
}

export const useChatActivityStore = create<ChatActivityStore>()((set) => ({
	openKey: null,
	rows: [],
	texts: {},
	requestItemBodies: null,
	open: (key, rows, texts, requestItemBodies) =>
		set({ openKey: key, rows, texts, requestItemBodies }),
	publish: (rows, texts, requestItemBodies) =>
		set({ rows, texts, requestItemBodies }),
	close: () =>
		set({ openKey: null, rows: [], texts: {}, requestItemBodies: null }),
}));
