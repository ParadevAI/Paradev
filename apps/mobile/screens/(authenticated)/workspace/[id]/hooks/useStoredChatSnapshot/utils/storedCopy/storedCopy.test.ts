import { expect, test } from "bun:test";
import {
	loadOlderIntoCache,
	loadStoredFirstPage,
	STORED_FIRST_PAGE,
	type StoredChat,
	withLoadedOlder,
} from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { QueryClient } from "@tanstack/react-query";
import { createChatStore } from "@/lib/chat-store";
import { memoryCacheFiles } from "@/lib/testing/memoryCacheFiles";
import { readStoredCopy, storedCopyWriter } from "./storedCopy";

function openStore() {
	const { files, paths } = memoryCacheFiles();
	const store = createChatStore(files, () => {});
	store.openAccount("ada");
	const write = storedCopyWriter(store);
	const keep = (chatSessionId: string, stored: StoredChat | null) => {
		write(chatSessionId, stored);
		store.flush();
	};
	return { store, paths, keep };
}

const page = async (text = "hi", seqs = [4, 5]) => {
	const stored = await loadStoredFirstPage("c1", async () => ({
		epoch: "e1",
		events: seqs.map((seq) => ({
			seq,
			version: seq,
			event: {
				type: "item",
				turnId: "t1",
				item: {
					id: `m${seq}`,
					kind: "agent_message",
					text,
					startedAtMs: seq,
				},
			} as DurableEvent,
		})),
		nextBeforeSeq: seqs[0] ?? null,
	}));
	if (!stored) throw new Error("no page");
	return stored;
};

test("a stored chat is shown again from the device, and a fresh page joins it", async () => {
	const { store, keep } = openStore();
	const kept = await page();
	keep("c1", kept);

	const copy = readStoredCopy("c1", store);
	expect(copy?.snapshot).toEqual(kept.snapshot);
	expect(copy?.nextBeforeSeq).toBe(4);
	expect(copy?.hasOlder).toBe(true);
	const joined = withLoadedOlder(await page("hi", [5, 6]), copy);
	expect([...joined.snapshot.items.keys()]).toEqual(["m4", "m5", "m6"]);
	expect(joined.nextBeforeSeq).toBe(4);
});

test("an approval's link does not reach the device, and a fresh page brings it back", async () => {
	const { store, keep } = openStore();
	const fresh = await loadStoredFirstPage("c1", async () => ({
		epoch: "e1",
		events: [
			{
				seq: 6,
				version: 6,
				event: {
					type: "item",
					turnId: "t1",
					item: {
						id: "approval",
						kind: "approval_request",
						targetItemId: null,
						title: "Sign in",
						startedAtMs: 6,
						status: "pending",
						link: { url: "https://auth.test/" },
					},
				} as DurableEvent,
			},
		],
		nextBeforeSeq: null,
	}));
	keep("c1", fresh);

	const copy = readStoredCopy("c1", store);
	expect(copy?.snapshot.cursor).toEqual({ epoch: "e1", seq: 6 });
	expect(copy?.snapshot.items.get("approval")?.item).not.toHaveProperty("link");
	expect(
		withLoadedOlder(fresh as StoredChat, copy).snapshot.items.get("approval"),
	).toEqual(fresh?.snapshot.items.get("approval"));
});

test("a copy cut to the size cap loads its older messages from the API", async () => {
	const { store, keep } = openStore();
	const fresh = await page("x".repeat(150_000));
	keep("c1", fresh);

	const copy = readStoredCopy("c1", store);
	expect([...(copy?.snapshot.items.keys() ?? [])]).toEqual(["m5"]);
	expect(copy?.snapshot.cursor).toEqual(fresh.snapshot.cursor);
	expect(copy?.hasOlder).toBe(true);

	const queryClient = new QueryClient();
	queryClient.setQueryData(["c1"], copy);
	const asked: (number | undefined)[] = [];
	const loaded = await loadOlderIntoCache(
		queryClient,
		["c1"],
		() => async (beforeSeq) => {
			asked.push(beforeSeq);
			const { epoch, envelopes } = await page("hi", [4]);
			const events = envelopes.map(({ cursor, version, event }) => ({
				seq: cursor.seq,
				version,
				event,
			}));
			return { epoch, events, nextBeforeSeq: null };
		},
	);
	expect(loaded).toBe(true);
	expect(asked).toEqual([5]);
	const shown = queryClient.getQueryData<StoredChat>(["c1"]);
	expect([...(shown?.snapshot.items.keys() ?? [])]).toEqual(["m4", "m5"]);
});

test("a copy of a page asks for the events before it, not only for those before its earlier turns", async () => {
	const { store, keep } = openStore();
	const turn = (seq: number) => ({
		seq,
		version: seq,
		event: {
			type: "turn",
			turn: { id: `t${seq}`, status: "completed", startedAtMs: seq },
		} as DurableEvent,
	});
	const { envelopes } = await page(
		"hi",
		Array.from({ length: STORED_FIRST_PAGE - 1 }, (_, index) => 100 + index),
	);
	const items = envelopes.map(({ cursor, version, event }, index) => ({
		seq: cursor.seq,
		version,
		event: { ...event, turnId: `t${1 + (index % 2)}` } as DurableEvent,
	}));
	const kept = await loadStoredFirstPage("c1", async () => ({
		epoch: "e1",
		events: [turn(1), turn(2), ...items],
		nextBeforeSeq: 100,
	}));
	keep("c1", kept);

	const copy = readStoredCopy("c1", store);
	expect(copy?.nextBeforeSeq).toBe(100);
	expect(copy?.snapshot).toEqual(kept?.snapshot);
});

test("a chat the API no longer has leaves the device", async () => {
	const { paths, keep } = openStore();
	keep("c1", await page());
	keep("c1", null);
	expect(paths()).toEqual([]);
});

test("a copy in another format is removed", () => {
	const { store, paths } = openStore();
	store.write("stored", "c1", null, () => '{"v":0}');
	store.flush();
	expect(readStoredCopy("c1", store)).toBeUndefined();
	expect(paths()).toEqual([]);
});
