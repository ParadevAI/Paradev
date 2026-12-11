/** A cloud chat the API keeps but the box no longer lists: it shows as ended, as desktop's stopped chat does. */
export function endedChat(state: {
	cloud: boolean;
	sessionsUnknown: boolean;
	sessionId: string | null;
	listed: boolean;
	stored: boolean;
	starting: boolean;
}): boolean {
	return (
		state.cloud &&
		!state.sessionsUnknown &&
		state.sessionId !== null &&
		!state.listed &&
		state.stored &&
		!state.starting
	);
}
