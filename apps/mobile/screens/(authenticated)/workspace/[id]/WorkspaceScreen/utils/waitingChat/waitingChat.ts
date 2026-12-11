import type { SessionTabKind } from "@/screens/(authenticated)/stores/lastSessionTabStore";

/**
 * A cloud chat opened before its box lists the sessions: its live view mounts
 * at once, over the stored copy, and holds typed prompts until the list says
 * whether the chat is still open, as desktop holds them while it checks.
 */
export function waitingChat(state: {
	cloud: boolean;
	hostKnown: boolean;
	sessionsUnknown: boolean;
	activeIsChat: boolean;
	launching: boolean;
	tabKind: SessionTabKind | null;
	chatClosed: boolean;
}): { waiting: boolean; holdsPrompts: boolean } {
	const waiting =
		state.cloud &&
		state.hostKnown &&
		state.sessionsUnknown &&
		!state.activeIsChat &&
		!state.launching &&
		state.tabKind === "chat";
	return { waiting, holdsPrompts: state.chatClosed || waiting };
}
