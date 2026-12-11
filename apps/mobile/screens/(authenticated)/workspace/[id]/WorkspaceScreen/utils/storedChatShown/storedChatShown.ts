export interface StoredChatInput {
	sessionId: string | null;
	fits: boolean;
	storedLoaded: boolean;
	hostKnown: boolean;
	waking: boolean;
	/** Null while the session's kind is still being looked up. */
	chat: boolean | null;
	/** No host yet and the box may still answer: a chat waits for its copy, as desktop draws nothing with no client. */
	waitsOnCopy: boolean;
}

/** "pending": the stored copy has not answered, or the session may be a terminal, so neither view shows yet. */
export function storedChatShown({
	sessionId,
	fits,
	storedLoaded,
	hostKnown,
	waking,
	chat,
	waitsOnCopy,
}: StoredChatInput): "chat" | "pending" | null {
	if (sessionId === null || !fits) return null;
	if (storedLoaded || (chat && !waitsOnCopy)) return "chat";
	if (!hostKnown && !waking) return null;
	return chat === false && hostKnown ? null : "pending";
}
