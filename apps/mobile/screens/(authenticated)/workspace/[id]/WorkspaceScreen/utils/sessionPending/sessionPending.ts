/** A cloud session the box does not list, while the API has not said whether it keeps it as a chat: neither a terminal nor ended yet. */
export function sessionPending(state: {
	cloud: boolean;
	storedChatsKnown: boolean;
	sessionId: string | null;
	listed: boolean;
}): boolean {
	return (
		state.cloud &&
		!state.storedChatsKnown &&
		state.sessionId !== null &&
		!state.listed
	);
}
