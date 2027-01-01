import { create } from "zustand";

interface SelectTextStore {
	text: string;
	open: (text: string) => void;
	close: () => void;
}

/** The message text the select-text sheet is open on. */
export const useSelectTextStore = create<SelectTextStore>()((set) => ({
	text: "",
	open: (text) => set({ text }),
	close: () => set({ text: "" }),
}));
