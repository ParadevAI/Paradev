import {
	applyBoxPressureMessage,
	type BoxPressureMessage,
	type BoxPressureState,
} from "@superset/shared/box-pressure";
import { create } from "zustand";

interface BoxPressureStore extends BoxPressureState {
	apply: (message: BoxPressureMessage) => void;
	dismiss: (workspaceId: string) => void;
	clear: () => void;
}

export const useBoxPressureStore = create<BoxPressureStore>()((set) => ({
	workspaces: {},
	dismissed: {},
	apply: (message) => set((state) => applyBoxPressureMessage(state, message)),
	dismiss: (workspaceId) =>
		set((state) => ({
			dismissed: { ...state.dismissed, [workspaceId]: true },
		})),
	clear: () => set({ workspaces: {}, dismissed: {} }),
}));
