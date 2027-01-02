import type { PendingPrompt } from "../../pendingPromptsStore";

/**
 * The prompts a chat screen took go first, in the order it took them, then the
 * ones no screen took, in the order given. Screens give prompts back one
 * request at a time, in the order the requests fail.
 */
export function inSentOrder(prompts: PendingPrompt[]): PendingPrompt[] {
	const taken = prompts
		.filter((prompt) => prompt.heldOrder !== undefined)
		.sort((a, b) => (a.heldOrder ?? 0) - (b.heldOrder ?? 0));
	return [
		...taken,
		...prompts.filter((prompt) => prompt.heldOrder === undefined),
	];
}
