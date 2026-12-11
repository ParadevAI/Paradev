/**
 * A cloud session the box does not list yet, while the box is still settling
 * after a wake and the API keeps it as a chat or has not answered. Once the box
 * has settled its list wins, as desktop stops waiting on stored chats once the
 * host answers.
 */
export function sessionPending(state: {
	cloud: boolean;
	settling: boolean;
	sessionId: string | null;
	listed: boolean;
	/** Null while the API has not answered. */
	stored: boolean | null;
}): boolean {
	return (
		state.cloud &&
		state.settling &&
		state.sessionId !== null &&
		!state.listed &&
		state.stored !== false
	);
}
