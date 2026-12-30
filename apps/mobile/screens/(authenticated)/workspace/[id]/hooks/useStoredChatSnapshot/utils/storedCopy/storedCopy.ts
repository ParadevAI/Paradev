import {
	STORED_FIRST_PAGE,
	type StoredChat,
	type StoredEnvelope,
	storedChat,
} from "@superset/chat/core";
import { decodeSnapshot, encodeSnapshot } from "@superset/chat/react";
import { z } from "zod";
import { type ChatStore, chatStore } from "@/lib/chat-store";

const placeSchema = z.object({
	seq: z.number(),
	version: z.number().optional(),
});
type Place = z.infer<typeof placeSchema>;

/** What the encoded snapshot does not say: where each event is in the chat, and where an older page starts. */
const placesSchema = z.object({
	epoch: z.string(),
	nextBeforeSeq: z.number().nullable(),
	turns: z.record(z.string(), placeSchema),
	items: z.record(z.string(), placeSchema),
});
type Places = z.infer<typeof placesSchema>;

/** The newest page of a chat that may have more loaded, with the turns its items are in. */
function newestPage(stored: StoredChat): StoredChat {
	const { chatSessionId, epoch, envelopes } = stored;
	const inOrder = [...envelopes].sort((a, b) => a.cursor.seq - b.cursor.seq);
	// A turn that began before the page comes with it, but the events after that turn do not.
	const start = stored.nextBeforeSeq ?? 0;
	const complete = inOrder.filter(({ cursor }) => cursor.seq >= start);
	const cut = complete.at(-STORED_FIRST_PAGE)?.cursor.seq;
	if (cut === undefined || cut === complete[0]?.cursor.seq) return stored;
	const newest = inOrder.filter(({ cursor }) => cursor.seq >= cut);
	const turnIds = new Set(
		newest.flatMap(({ event }) => (event.type === "item" ? event.turnId : [])),
	);
	const theirTurns = inOrder.filter(
		({ cursor, event }) =>
			cursor.seq < cut && event.type === "turn" && turnIds.has(event.turn.id),
	);
	return storedChat(chatSessionId, epoch, [...theirTurns, ...newest], cut);
}

function encodeCopy(stored: StoredChat): string | null {
	const page = newestPage(stored);
	const text = encodeSnapshot(page.snapshot);
	if (!text) return null;
	const places: Places = {
		epoch: page.epoch,
		nextBeforeSeq: page.nextBeforeSeq,
		turns: {},
		items: {},
	};
	for (const { cursor, version, event } of page.envelopes) {
		const place = { seq: cursor.seq, version };
		if (event.type === "item") places.items[event.item.id] = place;
		else if (event.type === "turn") places.turns[event.turn.id] = place;
	}
	return `${JSON.stringify(places)}\n${text}`;
}

function decodePlaces(line: string): Places | null {
	try {
		return placesSchema.parse(JSON.parse(line));
	} catch {
		return null;
	}
}

function decodeCopy(chatSessionId: string, text: string): StoredChat | null {
	const end = text.indexOf("\n");
	const places = decodePlaces(text.slice(0, end));
	const copy = places && decodeSnapshot(text.slice(end + 1));
	if (!copy) return null;
	const { epoch } = places;
	const envelope = (
		{ seq, version }: Place,
		event: StoredEnvelope["event"],
	): StoredEnvelope => ({
		v: 1,
		sessionId: chatSessionId,
		ts: 0,
		cursor: { epoch, seq },
		event,
		version,
	});
	const turns = [...copy.snapshot.turns.values()].flatMap((turn) => {
		const place = places.turns[turn.id];
		return place ? [envelope(place, { type: "turn", turn })] : [];
	});
	const items = [...copy.snapshot.items.values()].flatMap(
		({ item, turnId }) => {
			const place = places.items[item.id];
			if (!place) return [];
			// The copy leaves out an approval's link and detail, so its version is not kept: a fresh one replaces it.
			const { seq, version } = place;
			const known = item.kind === "approval_request" ? undefined : version;
			return [
				envelope({ seq, version: known }, { type: "item", item, turnId }),
			];
		},
	);
	const [first] = items;
	if (!first) return null;
	return storedChat(
		chatSessionId,
		epoch,
		[...turns, ...items].sort((a, b) => a.cursor.seq - b.cursor.seq),
		copy.cut ? first.cursor.seq : places.nextBeforeSeq,
	);
}

/** The stored chat this device kept, to show until the API answers. A fresh page joins it as it joins any earlier read. */
export function readStoredCopy(
	chatSessionId: string,
	store: ChatStore = chatStore,
): StoredChat | undefined {
	const text = store.read("stored", chatSessionId);
	if (text === null) return undefined;
	const copy = decodeCopy(chatSessionId, text);
	if (!copy) {
		store.remove("stored", chatSessionId);
		return undefined;
	}
	return copy;
}

/** The newest state in the copy and how much it holds; null from an API that does not send versions. */
function versionOf({ epoch, envelopes }: StoredChat): string | null {
	let newest = 0;
	for (const { version } of envelopes) {
		if (version === undefined) return null;
		newest = Math.max(newest, version);
	}
	return `${epoch}:${newest}/${envelopes.length}`;
}

/** Taken before the API is asked, so an answer that lands after sign-out is not kept. Null removes the copy. */
export function storedCopyWriter(store: ChatStore = chatStore) {
	const write = store.writer("stored");
	return (chatSessionId: string, stored: StoredChat | null) =>
		write(
			chatSessionId,
			stored && versionOf(stored),
			() => stored && encodeCopy(stored),
		);
}
