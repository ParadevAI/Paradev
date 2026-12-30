import { expect, test } from "bun:test";
import type { DurableEvent } from "../../protocol";
import {
	fetchOlderStoredPage,
	loadStoredChat,
	loadStoredFirstPage,
	STORED_FIRST_PAGE,
	STORED_MAX_EVENTS,
	type StoredChat,
	type StoredEventsPage,
	withKeptBodies,
	withLoadedOlder,
	withOlderPage,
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
	epoch = "e1",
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
		return { epoch, events, nextBeforeSeq: from > 1 ? from : null };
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

/** The first `pages` pages of two events of a chat of `count` events, loaded one after another. */
async function loadedPages(count: number, pages: number, epoch = "e1") {
	const fetchPage = storedPages(count, [], epoch);
	let stored = (await loadStoredFirstPage("s1", fetchPage, 2)) as StoredChat;
	for (let page = 1; page < pages; page += 1) {
		stored = withOlderPage(
			stored,
			await fetchOlderStoredPage(stored, fetchPage, 2),
		);
	}
	return stored;
}

test("an older page goes in front of the loaded one", async () => {
	const first = await loadedPages(6, 1);
	const asked: [number | undefined, number][] = [];
	const older = await fetchOlderStoredPage(first, storedPages(6, asked), 2);
	const stored = withOlderPage(first, older);
	expect(asked).toEqual([[5, 2]]);
	expect(ids(stored)).toEqual(["m3", "m4", "m5", "m6"]);
	expect(stored.hasOlder).toBe(true);
});

test("an older page read before a refetch moved the chat is dropped", async () => {
	const first = await loadedPages(6, 1);
	const older = await fetchOlderStoredPage(first, storedPages(6), 2);
	const refetched = await loadedPages(8, 1);
	expect(ids(withOlderPage(refetched, older))).toEqual(["m7", "m8"]);
});

test("a refetch keeps the older pages already loaded", async () => {
	const kept = await loadedPages(10, 3);
	const fresh = await loadedPages(11, 1);
	const stored = withLoadedOlder(fresh, kept);
	expect(ids(stored)).toEqual(["m5", "m6", "m7", "m8", "m9", "m10", "m11"]);
	expect(stored.nextBeforeSeq).toBe(kept.nextBeforeSeq);
});

test("a refetch in a new epoch drops the older pages", async () => {
	const kept = await loadedPages(10, 3);
	const fresh = await loadedPages(11, 1, "e2");
	expect(ids(withLoadedOlder(fresh, kept))).toEqual(["m10", "m11"]);
});

test("a refetch that no longer reaches the older pages drops them", async () => {
	const kept = await loadedPages(10, 3);
	const fresh = await loadedPages(20, 1);
	expect(ids(withLoadedOlder(fresh, kept))).toEqual(["m19", "m20"]);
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
	const first = await loadedPages(500, 1);
	const older = await fetchOlderStoredPage(first, async () => ({
		epoch: "e1",
		events: [],
		nextBeforeSeq: 7,
	}));
	expect(withOlderPage(first, older).hasOlder).toBe(false);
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

/** A chat of one tool call, read with its body or outlined. */
async function toolChat(call: {
	status: string;
	completedAtMs?: number;
	outlined?: boolean;
}) {
	const { outlined, ...state } = call;
	const item = {
		id: "c1",
		kind: "tool_call",
		title: "ls",
		toolKind: "execute",
		toolName: "Bash",
		startedAtMs: 1,
		...state,
		...(outlined
			? { content: [], bodyOmitted: true }
			: { content: [{ type: "text", text: "a.ts" }] }),
	};
	const event = { type: "item", turnId: "t1", item } as DurableEvent;
	return (await loadStoredFirstPage("s1", async () => ({
		epoch: "e1",
		events: [{ seq: 1, event }],
		nextBeforeSeq: null,
	}))) as StoredChat;
}

const omits = (chat: StoredChat) =>
	chat.snapshot.items.get("c1")?.item.bodyOmitted === true;

test("an outlined reread keeps the body of a finished tool call", async () => {
	const done = { status: "completed", completedAtMs: 5 };
	const kept = await toolChat(done);
	const fresh = await toolChat({ ...done, outlined: true });
	expect(omits(fresh)).toBe(true);
	expect(omits(withKeptBodies(fresh, kept))).toBe(false);
});

test("an outlined reread drops the body of a call that finished since", async () => {
	const kept = await toolChat({ status: "running" });
	const fresh = await toolChat({
		status: "completed",
		completedAtMs: 5,
		outlined: true,
	});
	expect(withKeptBodies(fresh, kept)).toEqual(fresh);
});
