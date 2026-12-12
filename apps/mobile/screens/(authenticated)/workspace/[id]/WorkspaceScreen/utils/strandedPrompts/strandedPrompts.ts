/**
 * Prompts queued under a session the box did not list go back to the composer.
 * They are never sent on to another session: the user typed them for this one.
 */
export function strandedPrompts(state: {
	previous: string;
	next: string | null;
	previousListed: boolean;
	queued: boolean;
	/** The launch returns its own prompts. */
	launch: boolean;
}): boolean {
	return (
		state.previous !== state.next &&
		!state.previousListed &&
		state.queued &&
		!state.launch
	);
}
