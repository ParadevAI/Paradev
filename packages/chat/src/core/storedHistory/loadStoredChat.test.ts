import { expect, test } from "bun:test";
import type { DurableEvent, Item } from "../../protocol";
import {
	fetchOlderStoredPage,
	loadStoredChat,
	loadStoredFirstPage,
	STORED_FIRST_PAGE,
	STORED_MAX_EVENTS,
	type StoredChat,
	type StoredEventsPage,
	withLoadedOlder,
	withOlderPage,
	withStoredBodies,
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

const call = (seq: number, version: number, fields: object = {}) => ({
	seq,
	version,
	event: {
		type: "item",
		turnId: "t1",
		item: {
			id: `c${seq}`,
			kind: "tool_call",
			title: "ls",
			toolKind: "execute",
			toolName: "mcp__shell__run",
			status: "completed",
			startedAtMs: seq,
			completedAtMs: 1,
			content: [],
			bodyOmitted: true,
			...fields,
		},
	} as DurableEvent,
});

async function chatOf(
	events: StoredEventsPage["events"],
	nextBeforeSeq: number | null = null,
) {
	return (await loadStoredFirstPage("s1", async () => ({
		epoch: "e1",
		events,
		nextBeforeSeq,
	}))) as StoredChat;
}

const itemOf = (chat: StoredChat, id: string) =>
	chat.snapshot.items.get(id)?.item;

const body = (seq: number, version: number) => ({
	seq: version,
	turnId: "t1",
	item: {
		...(call(seq, version).event as { item: Item }).item,
		content: [{ type: "text", text: `body ${version}` }],
		bodyOmitted: undefined,
	} as Item,
});

test("a body changes only its own item, and outlives a rebuild of the chat", async () => {
	const stored = await chatOf([call(1, 1), call(2, 2)]);
	const filled = withStoredBodies(stored, [body(2, 2)]);
	expect(itemOf(filled, "c1")).toBe(itemOf(stored, "c1") as Item);
	expect(itemOf(filled, "c2")).toMatchObject({
		content: [{ type: "text", text: "body 2" }],
	});

	const reread = withLoadedOlder(
		await chatOf([call(1, 1), call(2, 2), call(3, 3)]),
		filled,
	);
	expect(itemOf(reread, "c1")).toBe(itemOf(filled, "c1") as Item);
	expect(itemOf(reread, "c2")).toBe(itemOf(filled, "c2") as Item);
});

test("a reread drops a body whose item changed, though its status and end did not", async () => {
	const filled = withStoredBodies(await chatOf([call(1, 1)]), [body(1, 1)]);
	const reread = withLoadedOlder(await chatOf([call(1, 5)]), filled);
	expect(itemOf(reread, "c1")?.bodyOmitted).toBe(true);
});

test("a body older than its row is not shown", async () => {
	const stored = await chatOf([call(1, 5)]);
	expect(withStoredBodies(stored, [body(1, 1)])).toBe(stored);
});

test("older pages with a call that still ran are read again, not kept", async () => {
	const kept = await chatOf([call(1, 1, { status: "running" }), call(2, 2)]);
	const fresh = await chatOf([call(2, 2), call(3, 3)], 2);
	const reread = withLoadedOlder(fresh, kept);
	expect(ids(reread)).toEqual(["c2", "c3"]);
	expect(reread.nextBeforeSeq).toBe(2);
});

const turn = (seq: number, version = seq, status = "completed") => ({
	seq,
	version,
	event: {
		type: "turn",
		turn: { id: `t${seq}`, status, startedAtMs: seq },
	} as DurableEvent,
});

test("a reread holds a turn that began before it once, at its place", async () => {
	const kept = await chatOf([turn(1), call(2, 2), turn(3), call(4, 4)]);
	const page = () => chatOf([turn(1, 9), call(4, 4), call(5, 5)], 4);
	const reread = withLoadedOlder(
		await page(),
		withLoadedOlder(await page(), kept),
	);
	expect(reread.envelopes.map(({ cursor }) => cursor.seq)).toEqual([
		1, 2, 3, 4, 5,
	]);
	expect(reread.envelopes[0]?.version).toBe(9);
	expect(reread.nextBeforeSeq).toBeNull();
});

test("a reread that goes further back than the copy starts where the reread does", async () => {
	const kept = await chatOf([turn(1), call(4, 4)], 4);
	const reread = withLoadedOlder(
		await chatOf([turn(1), call(3, 3), call(4, 4)], 3),
		kept,
	);
	expect(ids(reread)).toEqual(["c3", "c4"]);
	expect(reread.nextBeforeSeq).toBe(3);
});

test("older pages with an approval that still waited are read again, not kept", async () => {
	const approval = (status: string) => ({
		seq: 1,
		version: 1,
		event: {
			type: "item",
			turnId: "t1",
			item: {
				id: "approval",
				kind: "approval_request",
				targetItemId: null,
				title: "Sign in",
				startedAtMs: 1,
				status,
			},
		} as DurableEvent,
	});
	const page = () => chatOf([call(2, 2), call(3, 3)], 2);
	const keptWith = async (status: string) =>
		withLoadedOlder(await page(), await chatOf([approval(status), call(2, 2)]));
	expect(ids(await keptWith("answered"))).toEqual(["approval", "c2", "c3"]);
	const reread = await keptWith("pending");
	expect(ids(reread)).toEqual(["c2", "c3"]);
	expect(reread.nextBeforeSeq).toBe(2);
});

test("older pages of a turn that still ran are read again, so a plan does not keep its old progress", async () => {
	const plan = {
		seq: 2,
		version: 4,
		event: {
			type: "item",
			turnId: "t1",
			item: {
				id: "plan",
				kind: "plan",
				startedAtMs: 2,
				entries: [{ text: "Build", status: "in_progress" }],
			},
		} as DurableEvent,
	};
	const kept = await chatOf([turn(1, 1, "running"), plan, call(3, 3)]);
	const reread = withLoadedOlder(
		await chatOf([turn(1, 9), call(3, 3), call(5, 5)], 3),
		kept,
	);
	expect(ids(reread)).toEqual(["c3", "c5"]);
	expect(reread.nextBeforeSeq).toBe(3);
});
