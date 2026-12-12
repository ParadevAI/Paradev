export interface StoredChatInput {
	sessionId: string | null;
	fits: boolean;
	storedLoaded: boolean;
	hostKnown: boolean;
	waking: boolean;
	/** Null while the session's kind is still being looked up. */
	chat: boolean | null;
}

/** "chat": the stored view, with its own loader until the copy answers. "pending": the session may be a terminal, so neither view shows yet. */
export function storedChatShown({
	sessionId,
	fits,
	storedLoaded,
	hostKnown,
	waking,
	chat,
}: StoredChatInput): "chat" | "pending" | null {
	if (sessionId === null || !fits) return null;
	if (storedLoaded || chat === true) return "chat";
	if (!hostKnown && !waking) return null;
	return chat === false && hostKnown ? null : "pending";
}
