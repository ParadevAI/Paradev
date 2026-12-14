import { expect, test } from "bun:test";
import {
	loadStoredFirstPage,
	type StoredChat,
	type StoredEventsPage,
} from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { QueryClient } from "@tanstack/react-query";
import { loadOlderIntoCache, withCachedOlder } from "./storedChatCache";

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
