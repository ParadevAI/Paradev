import { type StoredChat, withStoredHistory } from "@superset/chat/core";
import { parseCursor, serializeCursor } from "@superset/chat/protocol";
import { decodeSnapshot, encodeSnapshot } from "@superset/chat/react";
import { type ChatStore, chatStore } from "@/lib/chat/chatStore";

/**
 * The encoded snapshot has no cursor when it was cut, but how far the copy goes
 * is still compared with the live chat. Nothing streams on from a stored chat.
 */
function encodeCopy({ snapshot }: StoredChat): string | null {
	const text = encodeSnapshot(snapshot);
	return text && snapshot.cursor
		? `${serializeCursor(snapshot.cursor)}\n${text}`
		: null;
}

function decodeCopy(copy: string) {
	const end = copy.indexOf("\n");
	const snapshot = decodeSnapshot(copy.slice(end + 1));
	if (end < 0 || !snapshot) return null;
	return { ...snapshot, cursor: parseCursor(copy.slice(0, end)) };
}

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
	const snapshot = decodeCopy(text);
	if (!snapshot) {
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

/** Taken before the API is asked, so an answer that lands after sign-out is not kept. Give it only what a finished load returned: an opening page would replace a fuller copy. Null removes the copy. */
export function storedCopyWriter(store: ChatStore = chatStore) {
	const write = store.writer("stored");
	return (chatSessionId: string, stored: StoredChat | null) =>
		write(chatSessionId, () => stored && encodeCopy(stored));
}
