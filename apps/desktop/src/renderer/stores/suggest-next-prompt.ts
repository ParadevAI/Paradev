import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

interface SuggestNextPromptState {
	enabled: boolean;
	setEnabled: (enabled: boolean) => void;
}

export const useSuggestNextPromptStore = create<SuggestNextPromptState>()(
	devtools(
		persist(
			(set) => ({
				enabled: false,
				setEnabled: (enabled) => set({ enabled }),
			}),
			{ name: "suggest-next-prompt", partialize: ({ enabled }) => ({ enabled }) },
		),
		{ name: "SuggestNextPromptStore" },
	),
);

export function useSuggestNextPromptEnabled(): boolean {
	return useSuggestNextPromptStore((state) => state.enabled);
}
