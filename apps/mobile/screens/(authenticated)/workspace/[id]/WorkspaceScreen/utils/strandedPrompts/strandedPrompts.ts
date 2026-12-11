/** Prompts queued under a session the box did not list follow the screen to the next chat, or go back to the composer. */
export function strandedPrompts(state: {
	previous: string | null;
	next: string | null;
	nextIsChat: boolean;
	listed: boolean;
	previousListed: boolean;
	queued: boolean;
}): "move" | "return" | null {
	if (
		!state.previous ||
		state.previous === state.next ||
		!state.listed ||
		state.previousListed ||
		!state.queued
	)
		return null;
	return state.next && state.nextIsChat ? "move" : "return";
}
