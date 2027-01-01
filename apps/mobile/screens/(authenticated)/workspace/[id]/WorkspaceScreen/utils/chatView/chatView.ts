export type ChatView = "live" | "stored";

/**
 * Which view an open chat gets, or null for the screen's other states. A cloud
 * chat shows its stored rows until its box has an address, as on desktop. An
 * address that failed shows the stored view with its notice, also with no rows.
 */
export function chatView(state: {
	chatOpen: boolean;
	hostKnown: boolean;
	cloud: boolean;
	/** The box failed or is archived, so no address will come. */
	boxEnded: boolean;
	unreachable: boolean;
	storedRows: boolean;
}): ChatView | null {
	if (!state.chatOpen) return null;
	if (state.hostKnown) return "live";
	if (!state.cloud || state.boxEnded) return null;
	return state.unreachable || state.storedRows ? "stored" : null;
}
