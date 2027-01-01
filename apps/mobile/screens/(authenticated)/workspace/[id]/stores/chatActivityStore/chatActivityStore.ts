import type { ItemBodiesStatus } from "@superset/chat/core";
import type { RequestItemBodies } from "@superset/chat/react";
import { create } from "zustand";
import type { ChatRow } from "../../utils/chatRows";

/** How the chat on screen reads the tool output its transcript left out. */
export interface ActivityBodies {
	request: RequestItemBodies;
	status?: ItemBodiesStatus;
	retry?: () => void;
}

interface ChatActivityStore {
	openKey: string | null;
	rows: ChatRow[];
	texts: Record<string, string>;
	bodies: ActivityBodies | null;
	open: (
		key: string,
		rows: ChatRow[],
		texts: Record<string, string>,
		bodies: ActivityBodies | null,
	) => void;
	publish: (
		rows: ChatRow[],
		texts: Record<string, string>,
		bodies: ActivityBodies | null,
	) => void;
	close: () => void;
}

export const useChatActivityStore = create<ChatActivityStore>()((set) => ({
	openKey: null,
	rows: [],
	texts: {},
	bodies: null,
	open: (key, rows, texts, bodies) =>
		set({ openKey: key, rows, texts, bodies }),
	publish: (rows, texts, bodies) => set({ rows, texts, bodies }),
	close: () => set({ openKey: null, rows: [], texts: {}, bodies: null }),
}));
