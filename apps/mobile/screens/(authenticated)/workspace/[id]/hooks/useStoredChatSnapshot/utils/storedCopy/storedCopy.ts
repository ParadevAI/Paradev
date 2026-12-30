import type { StoredChat } from "@superset/chat/core";
import { decodeSnapshot, encodeSnapshot } from "@superset/chat/react";
import { type ChatStore, chatStore } from "@/lib/chat/chatStore";

/**
 * The stored chat this device kept, to show until the API answers. It has no
 * tool bodies, so it holds no envelopes: a fresh page replaces it whole, and
 * older pages load only in front of a fresh one.
 */
export function readStoredCopy(
	chatSessionId: string,
	store: ChatStore = chatStore,
): StoredChat | undefined {
	const text = store.read("stored", chatSessionId);
	if (text === null) return undefined;
	const snapshot = decodeSnapshot(text);
	if (!snapshot?.cursor) {
		store.remove("stored", chatSessionId);
		return undefined;
	}
	return {
		chatSessionId,
		epoch: snapshot.cursor.epoch,
		envelopes: [],
		snapshot,
		nextBeforeSeq: null,
		hasOlder: false,
		truncated: false,
	};
}

/** Taken before the API is asked, so an answer that lands after sign-out is not kept. Null removes the copy. */
export function storedCopyWriter(store: ChatStore = chatStore) {
	const write = store.writer("stored");
	return (chatSessionId: string, stored: StoredChat | null) =>
		write(chatSessionId, () => stored && encodeSnapshot(stored.snapshot));
}
