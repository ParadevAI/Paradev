import { expect, test } from "bun:test";
import type { DurableEvent } from "../../protocol";
import {
	loadStoredFirstPage,
	type StoredChat,
	type StoredEventsPage,
} from "./loadStoredChat";
import {
	loadOlderIntoCache,
	putBodiesInCache,
	type StoredChatCacheClient,
	withCachedOlder,
} from "./storedChatCache";

const KEY = ["s1"];

/** One cached chat, as a query client holds it. */
function cacheOf(initial: StoredChat) {
	let held: StoredChat | null | undefined = initial;
	const client: StoredChatCacheClient = {
		getQueryData: () => held,
		setQueryData: (_key, updater) => {
			held = updater(held);
		},
	};
	const put = (chat: StoredChat) => {
		held = chat;
	};
	return { client, put, chat: () => held as StoredChat };
}

/** A chat of events 1..`count`, paged back from the newest, two events a page. */
function pages(count: number, epoch = "e1") {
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
		return { epoch, events, nextBeforeSeq: from > 1 ? from : null };
	};
}

async function newestPage(count: number) {
	return (await loadStoredFirstPage("s1", pages(count), 2)) as StoredChat;
}

const ids = (chat: StoredChat | null | undefined) => [
	...(chat?.snapshot.items.keys() ?? []),
];

test("a refetch keeps the older messages the reader loaded", async () => {
	const { client } = cacheOf(await newestPage(10));
	await loadOlderIntoCache(client, KEY, () => pages(10));
	await loadOlderIntoCache(client, KEY, () => pages(10));

	const refetched = withCachedOlder(client, KEY, await newestPage(11));
	expect(ids(refetched)).toEqual(["m5", "m6", "m7", "m8", "m9", "m10", "m11"]);
});

/** Pages of a 6-event chat, each read held until the test moves the cache to `moveTo` events. */
function readsDuringRefetch(
	{ put }: ReturnType<typeof cacheOf>,
	moveTo: number[],
) {
	let reads = 0;
	return async (beforeSeq: number | undefined): Promise<StoredEventsPage> => {
		const count = moveTo[reads];
		reads += 1;
		const page = await pages(6)(beforeSeq);
		if (count !== undefined) put(await newestPage(count));
		return page;
	};
}

test("an older page read before a refetch moved the chat is read again from the new start", async () => {
	const cache = cacheOf(await newestPage(6));
	const { client } = cache;
	const fetchPage = readsDuringRefetch(cache, [8]);

	const loaded = await loadOlderIntoCache(
		client,
		KEY,
		() => async (b) => (b === 7 ? pages(8)(b) : fetchPage(b)),
	);

	expect(loaded).toBe(true);
	expect(ids(cache.chat())).toEqual(["m5", "m6", "m7", "m8"]);
});

test("loading older reports false when refetches keep moving the chat", async () => {
	const cache = cacheOf(await newestPage(6));
	const { client } = cache;
	const fetchPage = readsDuringRefetch(cache, [8, 10]);

	const loaded = await loadOlderIntoCache(client, KEY, () => fetchPage);

	expect(loaded).toBe(false);
	expect(ids(cache.chat())).toEqual(["m9", "m10"]);
});

test("loading older reports true when there is nothing older", async () => {
	const cache = cacheOf(await newestPage(2));
	const { client } = cache;

	expect(await loadOlderIntoCache(client, KEY, () => pages(2))).toBe(true);
});

test("scrolling up a chat that started again shows its newest page and nothing of the old one", async () => {
	const { client, chat } = cacheOf(await newestPage(10));

	expect(await loadOlderIntoCache(client, KEY, () => pages(4, "e2"))).toBe(
		true,
	);
	expect(chat().epoch).toBe("e2");
	expect(ids(chat())).toEqual(["m3", "m4"]);
});

test("bodies of a chat that started again since are refused", async () => {
	const cache = cacheOf(await newestPage(2));
	const before = cache.chat();
	expect(putBodiesInCache(cache.client, KEY, { epoch: "e2", items: [] })).toBe(
		false,
	);
	expect(cache.chat()).toBe(before);
});
