import { create } from "zustand";
import type { PendingPrompt } from "../pendingPromptsStore";

/** `unreachable`: no answer came, so the box may or may not have the prompt. */
export type SendOutcome = "sent" | "unreachable" | "gone" | "refused";

/**
 * `timeout`: the send limit passed, and a new start of the app tries again.
 * `blocked`: the workspace or the chat cannot take prompts, so only a screen tries again.
 */
export type GaveUp = "timeout" | "blocked";

interface BackgroundChatsStore {
	shownCount: Record<string, number>;
	/** When the chat's prompts began to wait with no screen. */
	leftAt: Record<string, number>;
	sending: Record<string, true>;
	/** Tries the box did not answer, since the last one it took. */
	retries: Record<string, number>;
	/** The chat each resumed chat replaced: it stays with the screen that shows that chat. */
	replaces: Record<string, string>;
	/** When a send last failed for a reason a check can clear: nothing more is sent before the box answers a newer check. */
	recheckAt: Record<string, number>;
	/** Chats a send found gone once; a second time gives up. */
	gone: Record<string, true>;
	/** Chats whose prompts now wait for a screen. */
	gaveUp: Record<string, GaveUp>;
	/** A screen shows the chat and sends for it; call the result when it stops. */
	show: (sessionId: string) => () => void;
	/** Prompts saved by the last run of the app wait with no screen from now. The chats it found blocked stay with the screen. */
	restored: (sessionIds: string[], blocked: string[]) => void;
	/** A resumed or launched chat takes over the id its prompts waited under. */
	replace: (fromSessionId: string, toSessionId: string) => void;
	began: (sessionId: string) => void;
	ended: (sessionId: string, outcome: SendOutcome) => void;
	giveUp: (sessionId: string, cause: GaveUp) => void;
	/** The app is in front again. Time with the app closed or behind does not count to the send limit. */
	resumed: () => void;
	/** The account signed out. Screens still open keep their count. */
	reset: () => void;
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
	if (!(key in record)) return record;
	const { [key]: _removed, ...rest } = record;
	return rest;
}

export const useBackgroundChatsStore = create<BackgroundChatsStore>()(
	(set) => ({
		shownCount: {},
		leftAt: {},
		sending: {},
		retries: {},
		replaces: {},
		recheckAt: {},
		gone: {},
		gaveUp: {},
		show: (sessionId) => {
			set((state) => ({
				shownCount: {
					...state.shownCount,
					[sessionId]: (state.shownCount[sessionId] ?? 0) + 1,
				},
			}));
			let shown = true;
			return () => {
				if (!shown) return;
				shown = false;
				set((state) => {
					const left = (state.shownCount[sessionId] ?? 1) - 1;
					if (left > 0)
						return { shownCount: { ...state.shownCount, [sessionId]: left } };
					return {
						shownCount: without(state.shownCount, sessionId),
						leftAt: { ...state.leftAt, [sessionId]: Date.now() },
						retries: without(state.retries, sessionId),
						recheckAt: without(state.recheckAt, sessionId),
						gone: without(state.gone, sessionId),
						gaveUp: without(state.gaveUp, sessionId),
					};
				});
			};
		},
		restored: (sessionIds, blocked) =>
			set((state) => {
				const fresh = sessionIds.filter((id) => !(id in state.leftAt));
				const waiting = fresh.filter((id) => !blocked.includes(id));
				const kept = fresh.filter((id) => blocked.includes(id));
				if (fresh.length === 0) return state;
				const now = Date.now();
				return {
					leftAt: {
						...state.leftAt,
						...Object.fromEntries(waiting.map((id) => [id, now])),
					},
					gaveUp: {
						...state.gaveUp,
						...Object.fromEntries(
							kept.map((id): [string, GaveUp] => [id, "blocked"]),
						),
					},
				};
			}),
		replace: (fromSessionId, toSessionId) =>
			set((state) => {
				const known =
					fromSessionId in state.leftAt || fromSessionId in state.shownCount;
				if (!known || fromSessionId === toSessionId) return state;
				return {
					leftAt: {
						...state.leftAt,
						[toSessionId]: state.leftAt[fromSessionId] ?? Date.now(),
					},
					replaces: { ...state.replaces, [toSessionId]: fromSessionId },
				};
			}),
		began: (sessionId) =>
			set((state) => ({ sending: { ...state.sending, [sessionId]: true } })),
		ended: (sessionId, outcome) =>
			set((state) => {
				const sending = without(state.sending, sessionId);
				if (!(sessionId in state.sending)) return state;
				if (outcome === "sent")
					return {
						sending,
						retries: without(state.retries, sessionId),
						recheckAt: without(state.recheckAt, sessionId),
						gone: without(state.gone, sessionId),
					};
				const recheckAt = { ...state.recheckAt, [sessionId]: Date.now() };
				if (outcome === "unreachable")
					return {
						sending,
						recheckAt,
						retries: {
							...state.retries,
							[sessionId]: (state.retries[sessionId] ?? 0) + 1,
						},
					};
				if (outcome === "gone" && !state.gone[sessionId])
					return {
						sending,
						recheckAt,
						gone: { ...state.gone, [sessionId]: true },
					};
				return {
					sending,
					gaveUp: { ...state.gaveUp, [sessionId]: "blocked" },
				};
			}),
		giveUp: (sessionId, cause) =>
			set((state) =>
				state.gaveUp[sessionId] === cause ||
				state.gaveUp[sessionId] === "blocked"
					? state
					: { gaveUp: { ...state.gaveUp, [sessionId]: cause } },
			),
		resumed: () =>
			set((state) => {
				const now = Date.now();
				return {
					leftAt: Object.fromEntries(
						Object.keys(state.leftAt).map((sessionId) => [sessionId, now]),
					),
					retries: {},
					gaveUp: Object.fromEntries(
						Object.entries(state.gaveUp).filter(
							([, cause]) => cause !== "timeout",
						),
					),
				};
			}),
		reset: () =>
			set({
				leftAt: {},
				sending: {},
				retries: {},
				replaces: {},
				recheckAt: {},
				gone: {},
				gaveUp: {},
			}),
	}),
);

export interface BackgroundChat {
	sessionId: string;
	workspaceId: string;
	leftAt: number;
}

/**
 * The chats to send for with no screen: one with prompts waiting, that no
 * screen shows itself or through the chat it replaced, and that has not given
 * up. A chat waits while a closed screen's request is in flight (`withScreen`),
 * so its prompts go out in the order they were sent.
 */
export function backgroundChats(
	pending: Record<string, PendingPrompt[]>,
	state: Pick<
		BackgroundChatsStore,
		"shownCount" | "leftAt" | "replaces" | "gaveUp"
	>,
	withScreen: Record<string, PendingPrompt[]> = {},
): BackgroundChat[] {
	const chats: BackgroundChat[] = [];
	for (const [sessionId, prompts] of Object.entries(pending)) {
		const first = prompts[0];
		const leftAt = state.leftAt[sessionId];
		if (!first || leftAt === undefined) continue;
		const replaced = state.replaces[sessionId];
		if (state.shownCount[sessionId] || state.gaveUp[sessionId]) continue;
		if (withScreen[sessionId]?.length) continue;
		if (replaced !== undefined && state.shownCount[replaced]) continue;
		chats.push({ sessionId, workspaceId: first.workspaceId, leftAt });
	}
	return chats;
}
