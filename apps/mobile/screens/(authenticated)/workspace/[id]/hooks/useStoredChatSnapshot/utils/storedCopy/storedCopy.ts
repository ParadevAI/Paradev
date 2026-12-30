import { type StoredChat, withStoredHistory } from "@superset/chat/core";
import { serializeCursor } from "@superset/chat/protocol";
import { decodeSnapshot, encodeSnapshot } from "@superset/chat/react";
import { type ChatStore, chatStore } from "@/lib/chat-store";

/**
 * The stored chat this device kept, to show until the API answers. It has no
 * tool bodies, so it holds no envelopes: a fresh page replaces it whole, and
 * older pages load only in front of a fresh one. Nothing streams on from a
 * stored chat, so its cursor only tells how far the copy goes.
 */
export function readStoredCopy(
	chatSessionId: string,
	store: ChatStore = chatStore,
): StoredChat | undefined {
	const text = store.read("stored", chatSessionId);
	if (text === null) return undefined;
	const copy = decodeSnapshot(text);
	if (!copy?.reaches) {
		store.remove("stored", chatSessionId);
		return undefined;
	}
	return {
		chatSessionId,
		epoch: copy.reaches.epoch,
		envelopes: [],
		snapshot: { ...copy.snapshot, cursor: copy.reaches },
		nextBeforeSeq: null,
		hasOlder: copy.cut,
		truncated: copy.cut,
	};
}

/** Still the device's copy, with no full page read since. */
export function isStoredCopy(stored: StoredChat): boolean {
	return stored.envelopes.length === 0;
}

/** The device's copy brought up to date by the opening page; null when events are missing between the two. */
export function overStoredCopy(
	opening: StoredChat,
	copy: StoredChat,
): StoredChat | null {
	if (opening.nextBeforeSeq === null) return opening;
	const [first] = opening.snapshot.items.keys();
	const meets =
		opening.epoch === copy.epoch &&
		first !== undefined &&
		copy.snapshot.items.has(first);
	if (!meets) return null;
	return {
		...copy,
		snapshot: withStoredHistory(copy.snapshot, opening.snapshot),
	};
}

/** Older pages add items without moving the newest event. */
function versionOf({ snapshot }: StoredChat): string | null {
	return (
		snapshot.cursor &&
		`${serializeCursor(snapshot.cursor)}/${snapshot.items.size}`
	);
}

/** Taken before the API is asked, so an answer that lands after sign-out is not kept. Give it only what a finished load returned: an opening page would replace a fuller copy. Null removes the copy. */
export function storedCopyWriter(store: ChatStore = chatStore) {
	const write = store.writer("stored");
	return (chatSessionId: string, stored: StoredChat | null) =>
		write(
			chatSessionId,
			stored && versionOf(stored),
			() => stored && encodeSnapshot(stored.snapshot),
		);
}
