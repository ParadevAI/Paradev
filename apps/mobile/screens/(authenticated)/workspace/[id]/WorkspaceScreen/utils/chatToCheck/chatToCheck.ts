/** The chat to ask the box about: only once the box answers, as desktop asks only on an open connection. */
export function chatToCheck(state: {
	reachable: boolean;
	checking: boolean;
	sessionId: string | null;
}): string | null {
	return state.reachable && state.checking ? state.sessionId : null;
}
