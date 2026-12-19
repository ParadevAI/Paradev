import type { ExternalApp } from "@superset/local-db";
import { create } from "zustand";

interface SetPreferredOpenInAppTarget {
	projectId: string;
	app: ExternalApp;
}

interface SetPreferredOpenInAppIntentState {
	target: SetPreferredOpenInAppTarget | null;
	request: (target: SetPreferredOpenInAppTarget) => void;
	clear: () => void;
}

export const useSetPreferredOpenInAppIntent =
	create<SetPreferredOpenInAppIntentState>((set) => ({
		target: null,
		request: (target) => set({ target }),
		clear: () => set({ target: null }),
	}));
