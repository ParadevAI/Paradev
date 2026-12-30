/**
 * Which view an open chat gets, or null for a wait state. The live view also
 * shows a cloud chat's stored rows while its box has no address yet, so its
 * list stays mounted when the address comes: a remounted one draws again.
 */
export function chatView(state: {
	chatOpen: boolean;
	hostKnown: boolean;
	cloud: boolean;
	resolving: boolean;
	unreachable: boolean;
	storedItems: number;
}): "live" | "stored" | null {
	if (!state.chatOpen) return null;
	if (state.hostKnown) return "live";
	if (!state.cloud) return null;
	if (state.unreachable) return "stored";
	return state.resolving && state.storedItems > 0 ? "live" : null;
}
