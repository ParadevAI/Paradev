import { expect, test } from "bun:test";
import {
	type DurableEvent,
	loadStoredFirstPage,
	type StoredChat,
	type StoredEventsPage,
} from "@superset/chat/core";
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

test("an older page read before a refetch moved the chat is dropped", async () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(KEY, await newestPage(6));
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const loading = loadOlderIntoCache(queryClient, KEY, () => async (before) => {
		await held;
		return pages(6)(before);
	});
	queryClient.setQueryData(KEY, await newestPage(8));
	release();
	await loading;
	expect(ids(queryClient.getQueryData<StoredChat>(KEY))).toEqual(["m7", "m8"]);
});
