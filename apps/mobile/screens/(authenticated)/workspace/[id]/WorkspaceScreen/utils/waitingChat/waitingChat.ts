import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

/**
 * A cloud chat opened before its box lists the sessions: its live view mounts
 * at once, over the stored copy. Typed prompts wait while a cloud box's list
 * is unknown, cached rows included, as desktop holds them while it checks.
 */
export function waitingChat(state: {
	cloud: boolean;
	hostKnown: boolean;
	sessionsUnknown: boolean;
	activeIsChat: boolean;
	launching: boolean;
	tabKind: SessionTabKind | null;
	chatClosed: boolean;
	/** A stored chat the box does not list. */
	ended: boolean;
}): { waiting: boolean; holdsPrompts: boolean } {
	const waiting =
		state.cloud &&
		state.hostKnown &&
		state.sessionsUnknown &&
		!state.activeIsChat &&
		!state.launching &&
		!state.ended &&
		state.tabKind === "chat";
	return {
		waiting,
		holdsPrompts:
			state.chatClosed || state.ended || (state.cloud && state.sessionsUnknown),
	};
}
