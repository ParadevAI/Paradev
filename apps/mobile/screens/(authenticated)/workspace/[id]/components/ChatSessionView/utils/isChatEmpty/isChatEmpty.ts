export interface ChatEmptyInput {
	history: "loaded" | "retrying" | "failed";
	rowCount: number;
	queuedCount: number;
	fresh?: boolean;
}

/**
 * True for a chat just made from New session that has no messages yet. An
 * opened chat with no messages stays blank, as desktop's pane does, so a
 * notice the agent adds on resume is its first row, not a swap.
 */
export function isChatEmpty({
	history,
	rowCount,
	queuedCount,
	fresh = false,
}: ChatEmptyInput): boolean {
	return fresh && history === "loaded" && rowCount === 0 && queuedCount === 0;
}
