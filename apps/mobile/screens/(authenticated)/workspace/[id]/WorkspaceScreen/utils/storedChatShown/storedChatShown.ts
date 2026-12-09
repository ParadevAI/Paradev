export interface StoredChatInput {
	sessionId: string | null;
	fits: boolean;
	storedLoaded: boolean;
	hostKnown: boolean;
	waking: boolean;
	chat: boolean;
}

export function storedChatShown({
	sessionId,
	fits,
	storedLoaded,
	hostKnown,
	waking,
	chat,
}: StoredChatInput): boolean {
	return (
		sessionId !== null &&
		fits &&
		(storedLoaded || ((hostKnown || waking) && chat))
	);
}
