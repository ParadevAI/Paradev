import type { SessionSnapshot } from "@superset/chat/core";
import type { ChatSession } from "@superset/chat/react";
import type { StoredChat } from "../../../../hooks/useStoredChatSnapshot";

export interface PagedHistory {
	hasOlder: boolean;
	loadOlder: () => Promise<boolean>;
	truncated: boolean;
	history: ChatSession["history"];
	retryHistory: () => void;
}

const firstItem = ({ items }: SessionSnapshot) => items.keys().next().value;

/** A device copy with a cursor is a whole chat; one without can miss its older part. */
function showsLiveStart(shown: SessionSnapshot, chat: PagedChat): boolean {
	const { snapshot, status } = chat;
	if (snapshot.items.size === 0) return false;
	if (firstItem(shown) !== firstItem(snapshot)) return false;
	return status === "ready" || snapshot.cursor !== null;
}

type PagedChat = Pick<
	ChatSession,
	"snapshot" | "status" | "hasOlder" | "loadOlder" | "history" | "retryHistory"
>;

/**
 * Where the messages before `shown` come from: the side that its first one is
 * from. The other side would load pages that are already on screen.
 */
export function pagedHistory(
	shown: SessionSnapshot,
	chat: PagedChat,
	stored: Pick<
		StoredChat,
		"hasOlder" | "loadOlder" | "truncated" | "failed" | "retrying" | "retry"
	>,
): PagedHistory {
	const { history, retryHistory } = chat;
	if (showsLiveStart(shown, chat)) {
		const { hasOlder, loadOlder } = chat;
		return { hasOlder, loadOlder, truncated: false, history, retryHistory };
	}
	const { hasOlder, loadOlder, truncated } = stored;
	const pages = { hasOlder, loadOlder, truncated };
	if (history !== "loaded" || chat.status === "ready" || !stored.failed)
		return { ...pages, history, retryHistory };
	return {
		...pages,
		history: stored.retrying ? "retrying" : "failed",
		retryHistory: stored.retry,
	};
}
