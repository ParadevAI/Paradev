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
	listedChats: readonly { id: string }[] | undefined;
}): { storedId: string | null; isChat: boolean } {
	const listed = sessionId
		? listedChats?.some((chat) => chat.id === sessionId)
			? sessionId
			: null
		: (listedChats?.[0]?.id ?? null);
	const storedId = !asked ? null : knownChat ? sessionId : listed;
	return { storedId, isChat: asked && (knownChat || storedId !== null) };
}
