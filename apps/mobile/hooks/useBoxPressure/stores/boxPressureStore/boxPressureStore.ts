import {
	applyBoxPressureMessage,
	type BoxPressureMessage,
	type BoxPressureState,
} from "@superset/shared/box-pressure";
import { create } from "zustand";

interface BoxPressureStore extends BoxPressureState {
	resizing: Record<string, true>;
	/** Resized boxes whose held report is still the one from their old size. */
	outdated: Record<string, true>;
	apply: (message: BoxPressureMessage) => void;
	dismiss: (workspaceId: string) => void;
	beginResize: (workspaceId: string) => void;
	endResize: (workspaceId: string, resized: boolean) => void;
	clear: () => void;
}

export const useBoxPressureStore = create<BoxPressureStore>()((set) => ({
	workspaces: {},
	dismissed: {},
	resizing: {},
	outdated: {},
	apply: (message) =>
		set((state) => {
			const next = applyBoxPressureMessage(state, message);
			const outdated = Object.fromEntries(
				Object.entries(state.outdated).filter(
					([workspaceId]) => next.workspaces[workspaceId]?.level === "critical",
				),
			);
			return { ...next, outdated };
		}),
	dismiss: (workspaceId) =>
		set((state) => ({
			dismissed: { ...state.dismissed, [workspaceId]: true },
		})),
	beginResize: (workspaceId) =>
		set((state) => ({ resizing: { ...state.resizing, [workspaceId]: true } })),
	endResize: (workspaceId, resized) =>
		set((state) => {
			const { [workspaceId]: _, ...resizing } = state.resizing;
			return resized && state.workspaces[workspaceId]?.level === "critical"
				? { resizing, outdated: { ...state.outdated, [workspaceId]: true } }
				: { resizing };
		}),
	clear: () => set({ workspaces: {}, dismissed: {} }),
}));
