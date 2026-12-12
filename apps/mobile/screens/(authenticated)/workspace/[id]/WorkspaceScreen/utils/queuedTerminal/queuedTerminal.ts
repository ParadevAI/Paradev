/** A terminal that gets the prompts queued for it: only once sends are no longer held. */
export function queuedTerminal(state: {
	terminalId: string | null;
	isChat: boolean;
	queued: boolean;
	held: boolean;
}): string | null {
	return state.terminalId && !state.isChat && state.queued && !state.held
		? state.terminalId
		: null;
}
