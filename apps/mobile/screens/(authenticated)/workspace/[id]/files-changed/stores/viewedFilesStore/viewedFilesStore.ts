import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ChatTurn } from "../../../hooks/useTurnChanges";

const NO_VIEWED_PATHS: string[] = [];

interface ViewedFilesStore {
	viewedByScope: Record<string, string[]>;
	toggleViewed: (
		workspaceId: string,
		turn: ChatTurn | null,
		path: string,
	) => void;
}

function scopeKey(workspaceId: string, turn: ChatTurn | null): string {
	return turn ? `${workspaceId}/${turn.sessionId}/${turn.turnId}` : workspaceId;
}

export const useViewedFilesStore = create<ViewedFilesStore>()(
	persist(
		(set) => ({
			viewedByScope: {},
			toggleViewed: (workspaceId, turn, path) =>
				set((state) => {
					const key = scopeKey(workspaceId, turn);
					const current = state.viewedByScope[key] ?? NO_VIEWED_PATHS;
					const next = current.includes(path)
						? current.filter((entry) => entry !== path)
						: [...current, path];
					return { viewedByScope: { ...state.viewedByScope, [key]: next } };
				}),
		}),
		{
			name: "viewed-diff-files",
			storage: createJSONStorage(() => AsyncStorage),
			version: 1,
			migrate: (persisted) => ({
				viewedByScope: (
					persisted as { viewedByWorkspace: Record<string, string[]> }
				).viewedByWorkspace,
			}),
		},
	),
);

/** The paths marked viewed in one turn's changes, or in the whole workspace's. */
export function useViewedPaths(
	workspaceId: string | null,
	turn: ChatTurn | null,
): string[] {
	return useViewedFilesStore(
		(state) =>
			state.viewedByScope[scopeKey(workspaceId ?? "", turn)] ?? NO_VIEWED_PATHS,
	);
}
