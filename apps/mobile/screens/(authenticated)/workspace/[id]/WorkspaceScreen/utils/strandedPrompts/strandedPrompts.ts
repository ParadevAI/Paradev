/**
 * Prompts queued under a session the box did not list. They move only when the
 * screen picked that chat itself and fell back to another chat; anything the
 * user chose, and any terminal, gets its prompts back in the composer.
 */
export function strandedPrompts(state: {
	previous: string;
	next: string | null;
	previousListed: boolean;
	queued: boolean;
	/** The launch returns its own prompts. */
	launch: boolean;
	/** The screen opened it as the newest stored chat, not the user. */
	picked: boolean;
	previousIsChat: boolean;
	/** The screen left it when the box listed, not on the user's switch. */
	fellBack: boolean;
	nextIsChat: boolean;
}): "move" | "return" | null {
	if (
		state.previous === state.next ||
		state.previousListed ||
		!state.queued ||
		state.launch
	)
		return null;
	return state.picked &&
		state.previousIsChat &&
		state.fellBack &&
		state.next &&
		state.nextIsChat
		? "move"
		: "return";
}
