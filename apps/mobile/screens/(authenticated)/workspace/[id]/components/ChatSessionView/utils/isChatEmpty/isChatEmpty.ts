export interface ChatEmptyInput {
	loaded: boolean;
	history: "loaded" | "retrying" | "failed";
	rowCount: number;
	launching: boolean;
	queuedCount: number;
	sessionStatus: string | undefined;
	fresh?: boolean;
}

/** True when the chat is known to have no messages and can take the first one. */
export function isChatEmpty({
	loaded,
	history,
	rowCount,
	launching,
	queuedCount,
	sessionStatus,
	fresh = false,
}: ChatEmptyInput): boolean {
	if (fresh) return history === "loaded" && rowCount === 0 && queuedCount === 0;
	return (
		loaded &&
		history === "loaded" &&
		rowCount === 0 &&
		!launching &&
		queuedCount === 0 &&
		sessionStatus !== undefined &&
		sessionStatus !== "dead"
	);
}
