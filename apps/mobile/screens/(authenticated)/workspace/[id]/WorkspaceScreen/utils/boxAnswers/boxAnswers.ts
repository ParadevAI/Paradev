/**
 * The box can answer for its chats: listed and not waking, as desktop asks only on an open connection.
 * A wake that failed is not waking: the box is asked as it was before the wake.
 */
export function boxAnswers(state: {
	host: boolean;
	terminalsReady: boolean;
	terminalsFailed: boolean;
	waking: boolean;
	wakeFailed: boolean;
}): boolean {
	return (
		state.host &&
		state.terminalsReady &&
		!state.terminalsFailed &&
		(!state.waking || state.wakeFailed)
	);
}
