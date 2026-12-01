import type { UserContent } from "@superset/chat/protocol";
import { create } from "zustand";

export const NO_PENDING_PROMPTS: UserContent[][] = [];

interface PendingPromptsStore {
	bySession: Record<string, UserContent[][]>;
	queue: (sessionId: string, content: UserContent[]) => void;
	clear: (sessionId: string) => void;
	move: (fromSessionId: string, toSessionId: string) => void;
}

export const usePendingPromptsStore = create<PendingPromptsStore>()((set) => ({
	bySession: {},
	queue: (sessionId, content) =>
		set((state) => ({
			bySession: {
				...state.bySession,
				[sessionId]: [...(state.bySession[sessionId] ?? []), content],
			},
		})),
	clear: (sessionId) =>
		set((state) => {
			if (!(sessionId in state.bySession)) return state;
			const { [sessionId]: _cleared, ...rest } = state.bySession;
			return { bySession: rest };
		}),
	move: (fromSessionId, toSessionId) =>
		set((state) => {
			const moving = state.bySession[fromSessionId];
			if (!moving || fromSessionId === toSessionId) return state;
			const { [fromSessionId]: _moved, ...rest } = state.bySession;
			return {
				bySession: {
					...rest,
					[toSessionId]: [...(rest[toSessionId] ?? []), ...moving],
				},
			};
		}),
}));
