import { create } from "zustand";

export interface MessageEdit {
	text: string;
	/** Resolves to false when the edit was not sent; the reason is already shown. */
	send: (text: string) => Promise<boolean>;
}

interface MessageEditStore {
	edit: MessageEdit | null;
	open: (edit: MessageEdit) => void;
	close: () => void;
}

/** The message the edit sheet is open on. */
export const useMessageEditStore = create<MessageEditStore>()((set) => ({
	edit: null,
	open: (edit) => set({ edit }),
	close: () => set({ edit: null }),
}));
