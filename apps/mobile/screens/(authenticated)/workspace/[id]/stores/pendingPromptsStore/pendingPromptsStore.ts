import type { UserContent } from "@superset/chat/protocol";
import { create } from "zustand";
import { restorePrompts, type SavedPrompts } from "./utils/restorePrompts";

export interface PendingPrompt {
	/** The same for each try, so the box takes the prompt once. */
	commandId: string;
	workspaceId: string;
	content: UserContent[];
	/** An earlier run of the app saved it. Only a chat takes it: a terminal would run old text. */
	fromLastRun?: true;
}

export type UnsentPrompt = Pick<PendingPrompt, "commandId" | "content">;

export const NO_PENDING_PROMPTS: PendingPrompt[] = [];

interface PendingPromptsStore {
	bySession: Record<string, PendingPrompt[]>;
	/** Prompts a chat screen has to send that the box has not taken. A new start of the app puts them back in the queue. */
	withScreen: Record<string, PendingPrompt[]>;
	/** The user the prompts belong to. Null until the prompts the last run saved are back in the queue. */
	ownerId: string | null;
	queue: (sessionId: string, prompt: PendingPrompt) => void;
	/** Prompts a chat screen gives back unsent go ahead of the ones queued after them. */
	queueFirst: (
		sessionId: string,
		workspaceId: string,
		prompts: UnsentPrompt[],
	) => void;
	remove: (sessionId: string, content: UserContent[]) => void;
	removeAll: (sessionId: string, contents: UserContent[][]) => void;
	/** The box took the prompt. A resumed chat can have moved it to a new id. */
	removeSent: (commandId: string) => void;
	clear: (sessionId: string) => void;
	clearFromLastRun: (sessionId: string) => void;
	move: (fromSessionId: string, toSessionId: string) => void;
	hold: (sessionId: string, workspaceId: string, prompt: UnsentPrompt) => void;
	release: (commandId: string) => void;
	restore: (saved: SavedPrompts | undefined, ownerId: string) => void;
	reset: () => void;
}

type Lists = Record<string, PendingPrompt[]>;

function withList(
	lists: Lists,
	sessionId: string,
	prompts: PendingPrompt[],
): Lists {
	const { [sessionId]: _replaced, ...rest } = lists;
	return prompts.length > 0 ? { ...rest, [sessionId]: prompts } : rest;
}

function withoutCommand(lists: Lists, commandId: string): Lists {
	for (const [sessionId, prompts] of Object.entries(lists)) {
		if (!prompts.some((prompt) => prompt.commandId === commandId)) continue;
		return withList(
			lists,
			sessionId,
			prompts.filter((prompt) => prompt.commandId !== commandId),
		);
	}
	return lists;
}

export const usePendingPromptsStore = create<PendingPromptsStore>()((set) => ({
	bySession: {},
	withScreen: {},
	ownerId: null,
	queue: (sessionId, prompt) =>
		set((state) => ({
			bySession: {
				...state.bySession,
				[sessionId]: [...(state.bySession[sessionId] ?? []), prompt],
			},
		})),
	queueFirst: (sessionId, workspaceId, prompts) =>
		set((state) => {
			if (prompts.length === 0) return state;
			const held = state.withScreen[sessionId] ?? [];
			const returned = prompts.map(
				(prompt) =>
					held.find((entry) => entry.commandId === prompt.commandId) ?? {
						...prompt,
						workspaceId,
					},
			);
			return {
				bySession: {
					...state.bySession,
					[sessionId]: [...returned, ...(state.bySession[sessionId] ?? [])],
				},
				withScreen: withList(
					state.withScreen,
					sessionId,
					held.filter((entry) => !returned.includes(entry)),
				),
			};
		}),
	remove: (sessionId, content) =>
		set((state) => {
			const prompts = state.bySession[sessionId];
			if (!prompts?.some((prompt) => prompt.content === content)) return state;
			return {
				bySession: withList(
					state.bySession,
					sessionId,
					prompts.filter((prompt) => prompt.content !== content),
				),
			};
		}),
	removeAll: (sessionId, contents) =>
		set((state) => {
			const prompts = state.bySession[sessionId];
			const left = prompts?.filter(
				(prompt) => !contents.includes(prompt.content),
			);
			if (!prompts || !left || left.length === prompts.length) return state;
			return { bySession: withList(state.bySession, sessionId, left) };
		}),
	removeSent: (commandId) =>
		set((state) => {
			const bySession = withoutCommand(state.bySession, commandId);
			return bySession === state.bySession ? state : { bySession };
		}),
	clear: (sessionId) =>
		set((state) =>
			sessionId in state.bySession
				? { bySession: withList(state.bySession, sessionId, []) }
				: state,
		),
	clearFromLastRun: (sessionId) =>
		set((state) => {
			const prompts = state.bySession[sessionId];
			if (!prompts?.some((prompt) => prompt.fromLastRun)) return state;
			return {
				bySession: withList(
					state.bySession,
					sessionId,
					prompts.filter((prompt) => !prompt.fromLastRun),
				),
			};
		}),
	move: (fromSessionId, toSessionId) =>
		set((state) => {
			const moving = state.bySession[fromSessionId];
			if (!moving || fromSessionId === toSessionId) return state;
			const rest = withList(state.bySession, fromSessionId, []);
			return {
				bySession: {
					...rest,
					[toSessionId]: [...(rest[toSessionId] ?? []), ...moving],
				},
			};
		}),
	hold: (sessionId, workspaceId, prompt) =>
		set((state) => {
			const held = state.withScreen[sessionId] ?? [];
			if (held.some((entry) => entry.commandId === prompt.commandId))
				return state;
			const queued = state.bySession[sessionId]?.find(
				(entry) => entry.commandId === prompt.commandId,
			);
			return {
				withScreen: {
					...state.withScreen,
					[sessionId]: [...held, queued ?? { ...prompt, workspaceId }],
				},
			};
		}),
	release: (commandId) =>
		set((state) => {
			const withScreen = withoutCommand(state.withScreen, commandId);
			return withScreen === state.withScreen ? state : { withScreen };
		}),
	restore: (saved, ownerId) =>
		set((state) => {
			const own = state.ownerId === null || state.ownerId === ownerId;
			return {
				ownerId,
				bySession: restorePrompts(
					saved?.ownerId === ownerId ? saved : undefined,
					own ? state.bySession : {},
				),
				withScreen: own ? state.withScreen : {},
			};
		}),
	reset: () => set({ bySession: {}, withScreen: {} }),
}));
