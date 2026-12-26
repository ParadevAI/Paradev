/** Which stored chat to load. A known chat is a chat whatever the database holds. */
export function storedChatTarget({
	sessionId,
	knownChat,
	asked,
	listedChats,
}: {
	sessionId: string | null;
	knownChat: boolean;
	asked: boolean;
	listedChats: readonly { id: string; harness: string | null }[] | undefined;
}): { storedId: string | null; isChat: boolean } {
	const listed = sessionId
		? listedChats?.some((chat) => chat.id === sessionId)
			? sessionId
			: null
		: newestStoredChat(listedChats);
	const storedId = !asked ? null : knownChat ? sessionId : listed;
	return { storedId, isChat: asked && (knownChat || storedId !== null) };
}

/** The chat that opens when no session is open: the newest the API lists with an agent. */
export function newestStoredChat(
	listedChats: readonly { id: string; harness: string | null }[] | undefined,
): string | null {
	return listedChats?.find((chat) => chat.harness)?.id ?? null;
}
