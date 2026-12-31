import type { SkippedMoveChat } from "renderer/routes/_authenticated/_dashboard/utils/groupMoveChats";
import { create } from "zustand";

export type WorkspaceMoveProgressStage =
	| "saving"
	| "creating"
	| "moving-chats"
	| "ready"
	| "partial"
	| "failed"
	| "cancelled"
	| "unverified";

export interface WorkspaceMoveProgress {
	id: string;
	/** The control plane's record of this move, once it began. */
	workspaceMoveId: string | null;
	name: string;
	destination: string;
	/** A new cloud workspace boots before any chat can copy into it. */
	toCloud: boolean;
	stayed: SkippedMoveChat[];
	/** Terminals that did not move and run again at the source. */
	stayedTerminals: string[];
	/** Terminals whose restart could not be confirmed. */
	notRestartedTerminals: string[];
	/** Moving the terminals goes on after the chats have moved. */
	terminalsPending: boolean;
	open: (() => void) | null;
	openOriginal?: () => void;
	stage: WorkspaceMoveProgressStage;
	chats: { total: number; ready: number; failed: number } | null;
	error: string | null;
	/** The stage the move was in when it failed: past `saving`, working agents were stopped. */
	failedDuring: WorkspaceMoveProgressStage | null;
	stopAndMove?: () => void;
	retry: (() => void) | null;
	cancel: (() => void) | null;
}

interface WorkspaceMoveProgressState {
	moves: Record<string, WorkspaceMoveProgress>;
	start: (move: WorkspaceMoveProgress) => void;
	update: (id: string, patch: Partial<WorkspaceMoveProgress>) => void;
	remove: (id: string) => void;
}

export const useWorkspaceMoveProgressStore = create<WorkspaceMoveProgressState>(
	(set) => ({
		moves: {},
		start: (move) =>
			set((state) => ({ moves: { ...state.moves, [move.id]: move } })),
		update: (id, patch) =>
			set((state) => {
				const move = state.moves[id];
				if (!move) return state;
				return { moves: { ...state.moves, [id]: { ...move, ...patch } } };
			}),
		remove: (id) =>
			set((state) => {
				const { [id]: _removed, ...moves } = state.moves;
				return { moves };
			}),
	}),
);

/** Saving and creating the destination take the first half; the chats share the rest. */
export function progressPercent(move: WorkspaceMoveProgress): number {
	switch (move.stage) {
		case "saving":
			return 10;
		case "creating":
			return 35;
		case "moving-chats": {
			const chats = move.chats;
			if (!chats || chats.total === 0) return 50;
			return 50 + Math.round((50 * (chats.ready + chats.failed)) / chats.total);
		}
		default:
			return 100;
	}
}
