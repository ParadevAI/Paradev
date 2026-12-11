/**
 * Which stored chat to load. A known chat is a chat even before the sync
 * switch answers; the database is asked only once it says sync is on.
 */
export function storedChatTarget({
	sessionId,
	knownChat,
	syncing,
	listedChats,
}: {
	sessionId: string | null;
	knownChat: boolean;
	syncing: boolean;
	listedChats: readonly { id: string }[] | undefined;
}): { storedId: string | null; isChat: boolean } {
	const listed = sessionId
		? listedChats?.some((chat) => chat.id === sessionId)
			? sessionId
			: null
		: (listedChats?.[0]?.id ?? null);
	const storedId = !syncing ? null : knownChat ? sessionId : listed;
	return { storedId, isChat: knownChat || storedId !== null };
}
