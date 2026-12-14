import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

/**
 * A cloud chat's live view, mounted before its box lists the chat: while the
 * list is unknown, and whenever typed prompts wait to go out, because only the
 * live view sends them. Once it has sent, it stays up for that chat until the
 * chat ends, holds included, as its unconfirmed sends live in it. Prompts are
 * held only while the chat is checked, resumed or ended, as desktop's pane
 * holds them.
 */
export function waitingChat(state: {
	cloud: boolean;
	hostKnown: boolean;
	sessionsUnknown: boolean;
	activeIsChat: boolean;
	launching: boolean;
	tabKind: SessionTabKind | null;
	/** Typed prompts wait in the screen's store for this chat. */
	pending: boolean;
	/** The live view already mounted to send this chat's prompts. */
	sentFrom: boolean;
	chatClosed: boolean;
	/** A stored chat the box does not list. */
	ended: boolean;
}): { waiting: boolean; holdsPrompts: boolean } {
	const sends = (state.pending && !state.chatClosed) || state.sentFrom;
	const waiting =
		state.cloud &&
		state.hostKnown &&
		!state.activeIsChat &&
		!state.launching &&
		!state.ended &&
		(state.sessionsUnknown ? state.tabKind === "chat" || sends : sends);
	return { waiting, holdsPrompts: state.chatClosed || state.ended };
}
