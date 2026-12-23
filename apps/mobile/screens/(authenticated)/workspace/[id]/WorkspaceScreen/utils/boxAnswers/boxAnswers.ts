/** The box can answer for its chats: listed and not waking, as desktop asks only on an open connection. */
export function boxAnswers(state: {
	host: boolean;
	terminalsReady: boolean;
	terminalsFailed: boolean;
	waking: boolean;
}): boolean {
	return (
		state.host &&
		state.terminalsReady &&
		!state.terminalsFailed &&
		!state.waking
	);
}
