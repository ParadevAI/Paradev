/**
 * A cloud session the box does not list yet, while the API has not answered,
 * or while a woken box settles and the API keeps it as a chat. Once the box
 * has settled and the API has answered, the box's list wins.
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
		state.sessionId !== null &&
		!state.listed &&
		(state.stored === null || (state.settling && state.stored))
	);
}
