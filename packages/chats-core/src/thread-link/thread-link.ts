const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const THREAD_LINK = new RegExp(
	`^(?:https?://[^/]+/|(?:superset|paradev)://)chats/(${ID})(?:/threads/|/?\\?(?:[^#]*&)?thread=)(${ID})(?:[/?#&].*)?$`,
	"i",
);

/** The thread a link points at, and its chat: `…/chats/<chat>?thread=<thread>` or `…/chats/<chat>/threads/<thread>`. */
export function threadFromLink(
	href: string | undefined,
): { chatId: string; threadId: string } | null {
	const [, chatId, threadId] = (href && THREAD_LINK.exec(href)) || [];
	return chatId && threadId ? { chatId, threadId } : null;
}
