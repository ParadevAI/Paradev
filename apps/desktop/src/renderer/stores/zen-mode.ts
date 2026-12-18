import { create } from "zustand";

interface ZenModeState {
	/** Which side panels were open before zen mode hid them; null outside it. */
	panelsBefore: { left: boolean; right: boolean } | null;
	setPanelsBefore: (panels: ZenModeState["panelsBefore"]) => void;
}

export const useZenModeStore = create<ZenModeState>((set) => ({
	panelsBefore: null,
	setPanelsBefore: (panelsBefore) => set({ panelsBefore }),
}));
