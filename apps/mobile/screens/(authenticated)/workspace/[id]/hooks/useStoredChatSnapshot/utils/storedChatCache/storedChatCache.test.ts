import { expect, test } from "bun:test";
import {
	type FetchStoredPage,
	loadStoredFirstPage,
	STORED_FIRST_PAGE,
	STORED_OPENING_PAGE,
	type StoredChat,
	type StoredEventsPage,
} from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { QueryClient } from "@tanstack/react-query";
import { createChatStore } from "@/lib/chat/chatStore";
import { readStoredCopy, storedCopyWriter } from "../storedCopy";
import {
	loadNewestIntoCache,
	loadOlderIntoCache,
	withCachedOlder,
} from "./storedChatCache";

const KEY = ["cloud", "chatHistory", "snapshot", "s1"];

/** A chat of events 1..`count`, paged back from the newest, two events a page. */
function pages(count: number) {
	return async (beforeSeq: number | undefined): Promise<StoredEventsPage> => {
		const top = beforeSeq ?? count + 1;
		const from = Math.max(1, top - 2);
		const events = [];
		for (let seq = from; seq < top; seq += 1) {
			events.push({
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
			});
		}
		return { epoch: "e1", events, nextBeforeSeq: from > 1 ? from : null };
	};
}

async function newestPage(count: number) {
	return (await loadStoredFirstPage("s1", pages(count), 2)) as StoredChat;
}

const ids = (chat: StoredChat | null | undefined) => [
	...(chat?.snapshot.items.keys() ?? []),
];

test("a refetch keeps the older messages the reader loaded", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await newestPage(10));
	await loadOlderIntoCache(queryClient, KEY, () => pages(10));
	await loadOlderIntoCache(queryClient, KEY, () => pages(10));

	const refetched = withCachedOlder(queryClient, KEY, await newestPage(11));
	expect(ids(refetched)).toEqual(["m5", "m6", "m7", "m8", "m9", "m10", "m11"]);
});

/** Pages of a 6-event chat, each read held until the test moves the cache to `moveTo` events. */
function readsDuringRefetch(queryClient: QueryClient, moveTo: number[]) {
	let reads = 0;
	return async (beforeSeq: number | undefined): Promise<StoredEventsPage> => {
		const count = moveTo[reads];
		reads += 1;
		const page = await pages(6)(beforeSeq);
		if (count !== undefined)
			queryClient.setQueryData(KEY, await newestPage(count));
		return page;
	};
}

test("an older page read before a refetch moved the chat is read again from the new start", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await newestPage(6));
	const fetchPage = readsDuringRefetch(queryClient, [8]);

	const loaded = await loadOlderIntoCache(
		queryClient,
		KEY,
		() => async (b) => (b === 7 ? pages(8)(b) : fetchPage(b)),
	);

	expect(loaded).toBe(true);
	expect(ids(queryClient.getQueryData<StoredChat>(KEY))).toEqual([
		"m5",
		"m6",
		"m7",
		"m8",
	]);
});

test("loading older reports false when refetches keep moving the chat", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await newestPage(6));
	const fetchPage = readsDuringRefetch(queryClient, [8, 10]);

	const loaded = await loadOlderIntoCache(queryClient, KEY, () => fetchPage);

	expect(loaded).toBe(false);
	expect(ids(queryClient.getQueryData<StoredChat>(KEY))).toEqual(["m9", "m10"]);
});

test("loading older reports true when there is nothing older", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await newestPage(2));

	expect(await loadOlderIntoCache(queryClient, KEY, () => pages(2))).toBe(true);
});

/** A chat of `count` finished tool calls, as the API sends it. */
function toolCalls(count: number, outline: boolean): FetchStoredPage {
	return async (beforeSeq, limit) => {
		const top = beforeSeq ?? count + 1;
		const from = Math.max(1, top - limit);
		const events = [];
		for (let seq = from; seq < top; seq += 1) {
			events.push({
				seq,
				event: {
					type: "item",
					turnId: "t1",
					item: {
						id: `c${seq}`,
						kind: "tool_call",
						title: "ls",
						toolKind: "execute",
						toolName: "Bash",
						status: "completed",
						startedAtMs: seq,
						completedAtMs: seq,
						...(outline
							? { content: [], bodyOmitted: true }
							: { content: [{ type: "text", text: `${seq}` }] }),
					},
				} as DurableEvent,
			});
		}
		return { epoch: "e1", events, nextBeforeSeq: from > 1 ? from : null };
	};
}

/** Opens the chat through a query, as the screen does; `drawn` ends the wait for its first rows. */
function open(queryClient: QueryClient, count: number) {
	const drawn = Promise.withResolvers<void>();
	const opened = Promise.withResolvers<void>();
	const done = queryClient.fetchQuery({
		queryKey: KEY,
		queryFn: () =>
			loadNewestIntoCache({
				queryClient,
				key: KEY,
				chatSessionId: "s1",
				fetchOpening: toolCalls(count, true),
				fetchFull: toolCalls(count, false),
				rowsDrawn: () => {
					opened.resolve();
					return drawn.promise;
				},
			}),
	});
	return { opened: opened.promise, drawn: drawn.resolve, done };
}

const cachedChat = (queryClient: QueryClient) =>
	queryClient.getQueryData<StoredChat>(KEY) as StoredChat;
const withoutBody = (chat: StoredChat) =>
	[...chat.snapshot.items.values()].filter(({ item }) => item.bodyOmitted)
		.length;

test("a small outline shows first, then every row gets its body", async () => {
	const queryClient = new QueryClient();
	const opening = open(queryClient, 300);
	await opening.opened;
	expect(cachedChat(queryClient).envelopes).toHaveLength(STORED_OPENING_PAGE);
	expect(withoutBody(cachedChat(queryClient))).toBe(STORED_OPENING_PAGE);

	opening.drawn();
	await opening.done;
	expect(cachedChat(queryClient).envelopes).toHaveLength(STORED_FIRST_PAGE);
	expect(withoutBody(cachedChat(queryClient))).toBe(0);
	expect(cachedChat(queryClient).snapshot.items.get("c300")?.item).toEqual(
		expect.objectContaining({ content: [{ type: "text", text: "300" }] }),
	);
});

test("a chat that grew past the opening page keeps its rows until the full page", async () => {
	const queryClient = new QueryClient();
	const first = open(queryClient, 100);
	first.drawn();
	await first.done;

	const shown: number[] = [];
	queryClient.getQueryCache().subscribe(() => {
		shown.push(cachedChat(queryClient).envelopes.length);
	});
	const again = open(queryClient, 100 + STORED_OPENING_PAGE + 10);
	again.drawn();
	await again.done;
	expect(Math.min(...shown)).toBe(100);
	expect(cachedChat(queryClient).envelopes).toHaveLength(150);
});

test("reaching the top during the full read waits for it instead of reading the same events", async () => {
	const queryClient = new QueryClient();
	const opening = open(queryClient, 300);
	await opening.opened;
	let reads = 0;
	const loaded = loadOlderIntoCache(queryClient, KEY, () => (before, limit) => {
		reads += 1;
		return toolCalls(300, false)(before, limit);
	});
	opening.drawn();

	expect(await loaded).toBe(true);
	expect(reads).toBe(0);
	expect(cachedChat(queryClient).envelopes).toHaveLength(STORED_FIRST_PAGE);
});

/** The files of one signed-in device. */
function openDevice() {
	const files = new Map<string, string>();
	const store = createChatStore(
		{
			read: (path) => files.get(path) ?? null,
			write: (path, value) => files.set(path, value),
			remove: (path) => files.delete(path),
			list: () => [],
			removeDirectory: () => files.clear(),
		},
		() => {},
	);
	store.openAccount("ada");
	return {
		copy: () => readStoredCopy("s1", store) as StoredChat,
		keep: storedCopyWriter(store),
	};
}

/** The next app start: the device's copy is all the cache holds. */
function coldStart(copy: StoredChat, count: number) {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, copy);
	return { queryClient, opening: open(queryClient, count) };
}

test("a cold start shows the device's copy, brings its end up to date, and keeps only the full page", async () => {
	const device = openDevice();
	const first = open(new QueryClient(), 300);
	first.drawn();
	device.keep("s1", await first.done);
	expect(device.copy().snapshot.items.size).toBe(STORED_FIRST_PAGE);

	const { queryClient, opening } = coldStart(device.copy(), 310);
	expect(ids(cachedChat(queryClient)).at(-1)).toBe("c300");
	await opening.opened;
	expect(ids(cachedChat(queryClient))).toHaveLength(STORED_FIRST_PAGE + 10);
	expect(ids(cachedChat(queryClient)).at(-1)).toBe("c310");
	expect(ids(device.copy()).at(-1)).toBe("c300");

	opening.drawn();
	device.keep("s1", await opening.done);
	expect(cachedChat(queryClient).envelopes).toHaveLength(STORED_FIRST_PAGE);
	expect(withoutBody(cachedChat(queryClient))).toBe(0);
	expect(device.copy().snapshot.items.size).toBe(STORED_FIRST_PAGE);
	expect(ids(device.copy()).at(-1)).toBe("c310");
});

test("a device's copy the opening page does not reach stays until the full page", async () => {
	const device = openDevice();
	const first = open(new QueryClient(), 100);
	first.drawn();
	device.keep("s1", await first.done);

	const { queryClient, opening } = coldStart(device.copy(), 400);
	const shown: number[] = [];
	queryClient.getQueryCache().subscribe(() => {
		shown.push(ids(cachedChat(queryClient)).length);
	});
	await opening.done;
	expect(Math.min(...shown)).toBe(STORED_FIRST_PAGE);
	expect(ids(cachedChat(queryClient)).at(-1)).toBe("c400");
	expect(withoutBody(cachedChat(queryClient))).toBe(0);
});
