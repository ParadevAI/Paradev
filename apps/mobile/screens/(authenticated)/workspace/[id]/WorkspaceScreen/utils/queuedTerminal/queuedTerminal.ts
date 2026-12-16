/** A terminal that gets the prompts queued for it. */
export function queuedTerminal(state: {
	terminalId: string | null;
	isChat: boolean;
	queued: boolean;
}): string | null {
	return state.terminalId && !state.isChat && state.queued
		? state.terminalId
		: null;
}
