import type { PromptSteer } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { create } from "zustand";
import { inSentOrder } from "./utils/inSentOrder";
import { restorePrompts, type SavedPrompts } from "./utils/restorePrompts";

export interface PendingPrompt {
	/** The same for each try, so the box takes the prompt once. */
	commandId: string;
	workspaceId: string;
	content: UserContent[];
	/** An earlier run of the app saved it. Only a chat takes it: a terminal would run old text. */
	fromLastRun?: true;
	steer?: PromptSteer;
	/** Its place among the prompts a chat screen took to send. A prompt no screen took has none, and goes after those. */
	heldOrder?: number;
}

export type UnsentPrompt = Pick<
	PendingPrompt,
	"commandId" | "content" | "steer"
>;

export const NO_PENDING_PROMPTS: PendingPrompt[] = [];

interface PendingPromptsStore {
	bySession: Record<string, PendingPrompt[]>;
	/** Prompts a chat screen has to send that the box has not taken. A new start of the app puts them back in the queue. */
	withScreen: Record<string, PendingPrompt[]>;
	/** The signed-in user the prompts belong to. */
	ownerId: string | null;
	/** The user signed out. A screen that closes after that gives back prompts, and they are not kept. */
	signedOut: boolean;
	nextHeldOrder: number;
	begin: (ownerId: string) => void;
	queue: (sessionId: string, prompt: PendingPrompt) => void;
	/** Prompts a chat screen gives back unsent go ahead of the ones no screen took, in the order the screen took them. */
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
	signedOut: false,
	nextHeldOrder: 1,
	begin: (ownerId) =>
		set((state) => {
			if (state.ownerId === ownerId && !state.signedOut) return state;
			const own = state.ownerId === null || state.ownerId === ownerId;
			return {
				ownerId,
				signedOut: false,
				bySession: own ? state.bySession : {},
				withScreen: own ? state.withScreen : {},
			};
		}),
	queue: (sessionId, prompt) =>
		set((state) =>
			state.signedOut
				? state
				: {
						bySession: {
							...state.bySession,
							[sessionId]: [...(state.bySession[sessionId] ?? []), prompt],
						},
					},
		),
	queueFirst: (sessionId, workspaceId, prompts) =>
		set((state) => {
			if (prompts.length === 0 || state.signedOut) return state;
			const held = state.withScreen[sessionId] ?? [];
			const returned = prompts.map(
				(prompt): PendingPrompt =>
					held.find((entry) => entry.commandId === prompt.commandId) ?? {
						heldOrder: 0,
						...prompt,
						workspaceId,
					},
			);
			const waiting = (state.bySession[sessionId] ?? []).filter(
				(entry) =>
					!returned.some((prompt) => prompt.commandId === entry.commandId),
			);
			return {
				bySession: {
					...state.bySession,
					[sessionId]: inSentOrder([...returned, ...waiting]),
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
			sessionId in state.bySession || sessionId in state.withScreen
				? {
						bySession: withList(state.bySession, sessionId, []),
						withScreen: withList(state.withScreen, sessionId, []),
					}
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
			if (fromSessionId === toSessionId) return state;
			const moved = (lists: Lists): Lists => {
				const moving = lists[fromSessionId];
				if (!moving) return lists;
				const rest = withList(lists, fromSessionId, []);
				return {
					...rest,
					[toSessionId]: [...(rest[toSessionId] ?? []), ...moving],
				};
			};
			const bySession = moved(state.bySession);
			const withScreen = moved(state.withScreen);
			return bySession === state.bySession && withScreen === state.withScreen
				? state
				: { bySession, withScreen };
		}),
	hold: (sessionId, workspaceId, prompt) =>
		set((state) => {
			const held = state.withScreen[sessionId] ?? [];
			if (
				state.signedOut ||
				held.some((entry) => entry.commandId === prompt.commandId)
			)
				return state;
			const queued = state.bySession[sessionId]?.find(
				(entry) => entry.commandId === prompt.commandId,
			);
			const taken: PendingPrompt = {
				...(queued ?? { ...prompt, workspaceId }),
				heldOrder: queued?.heldOrder ?? state.nextHeldOrder,
			};
			return {
				nextHeldOrder: state.nextHeldOrder + 1,
				withScreen: { ...state.withScreen, [sessionId]: [...held, taken] },
			};
		}),
	release: (commandId) =>
		set((state) => {
			const withScreen = withoutCommand(state.withScreen, commandId);
			return withScreen === state.withScreen ? state : { withScreen };
		}),
	restore: (saved, ownerId) =>
		set((state) => {
			if (state.ownerId !== ownerId || state.signedOut) return state;
			const bySession = restorePrompts(
				saved?.ownerId === ownerId ? saved : undefined,
				state.bySession,
			);
			const orders = Object.values(bySession)
				.flat()
				.map((prompt) => prompt.heldOrder ?? 0);
			return {
				bySession,
				nextHeldOrder: Math.max(
					state.nextHeldOrder,
					...orders.map((n) => n + 1),
				),
			};
		}),
	reset: () =>
		set({ bySession: {}, withScreen: {}, ownerId: null, signedOut: true }),
}));
