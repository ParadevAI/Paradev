import { expect, test } from "bun:test";
import type { DurableEvent } from "../../protocol";
import {
	loadOlderStoredPage,
	loadStoredChat,
	loadStoredFirstPage,
	STORED_FIRST_PAGE,
	STORED_MAX_EVENTS,
	type StoredEventsPage,
} from "./loadStoredChat";

function message(seq: number) {
	return {
		seq,
		event: {
			type: "item",
			turnId: "t1",
			item: {
				id: `m${seq}`,
				kind: "agent_message",
				text: `${seq}`,
				startedAtMs: seq,
			},
		} as DurableEvent,
	};
}

/** A chat of events 1..`count`, paged back from the newest. */
function storedPages(
	count: number,
	asked: [number | undefined, number][] = [],
) {
	return async (
		beforeSeq: number | undefined,
		limit: number,
	): Promise<StoredEventsPage> => {
		asked.push([beforeSeq, limit]);
		const top = beforeSeq ?? count + 1;
		const from = Math.max(1, top - limit);
		const events = [];
		for (let seq = from; seq < top; seq += 1) events.push(message(seq));
		return { epoch: "e1", events, nextBeforeSeq: from > 1 ? from : null };
	};
}

const ids = (chat: { snapshot: { items: Map<string, unknown> } } | null) => [
	...(chat?.snapshot.items.keys() ?? []),
];

test("opens on the newest page only, with older events left to load", async () => {
	const asked: [number | undefined, number][] = [];
	const stored = await loadStoredFirstPage("s1", storedPages(500, asked));
	expect(asked).toEqual([[undefined, STORED_FIRST_PAGE]]);
	expect(stored?.snapshot.items.size).toBe(STORED_FIRST_PAGE);
	expect(stored?.hasOlder).toBe(true);
	expect(stored?.truncated).toBe(false);
});

test("an older page goes in front of the loaded one", async () => {
	const fetchPage = storedPages(6);
	const first = await loadStoredFirstPage("s1", (before) =>
		fetchPage(before, 2),
	);
	const asked: [number | undefined, number][] = [];
	const older = await loadOlderStoredPage(
		first as NonNullable<typeof first>,
		storedPages(6, asked),
		2,
	);
	expect(asked).toEqual([[5, 2]]);
	expect(ids(older)).toEqual(["m3", "m4", "m5", "m6"]);
	expect(older.hasOlder).toBe(true);
});

test("loads the whole chat for a view that cannot load older pages", async () => {
	const stored = await loadStoredChat("s1", storedPages(1500));
	expect(stored?.snapshot.items.size).toBe(1500);
	expect(stored?.hasOlder).toBe(false);
	expect(stored?.truncated).toBe(false);
});

test("a chat longer than the cap keeps its newest events and is marked truncated", async () => {
	const stored = await loadStoredChat(
		"s1",
		storedPages(STORED_MAX_EVENTS + 50),
	);
	expect(stored?.snapshot.items.size).toBe(STORED_MAX_EVENTS);
	expect(ids(stored)[0]).toBe("m51");
	expect(stored?.truncated).toBe(true);
	expect(stored?.hasOlder).toBe(false);
});

test("an empty older page ends the paging", async () => {
	const first = await loadStoredFirstPage("s1", storedPages(500));
	const older = await loadOlderStoredPage(
		first as NonNullable<typeof first>,
		async () => ({ epoch: "e1", events: [], nextBeforeSeq: 7 }),
	);
	expect(older.hasOlder).toBe(false);
});

test("is null when the database holds no copy of the chat", async () => {
	expect(
		await loadStoredChat("s1", async () => ({
			epoch: null,
			events: [],
			nextBeforeSeq: null,
		})),
	).toBeNull();
});

test("is null when the copy has an epoch but no events", async () => {
	expect(
		await loadStoredChat("s1", async () => ({
			epoch: "e1",
			events: [],
			nextBeforeSeq: null,
		})),
	).toBeNull();
});
