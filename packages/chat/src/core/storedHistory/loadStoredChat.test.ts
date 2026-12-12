import { expect, test } from "bun:test";
import type { DurableEvent } from "../../protocol";
import { loadStoredChat, type StoredEventsPage } from "./loadStoredChat";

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

/** Pages of two events back from seq 12; the oldest page is the one starting after `first`. */
function storedPages(first: number, asked: (number | undefined)[] = []) {
	return async (beforeSeq: number | undefined): Promise<StoredEventsPage> => {
		asked.push(beforeSeq);
		const top = beforeSeq ?? 13;
		const from = Math.max(1, top - 2);
		const events = [];
		for (let seq = from; seq < top; seq += 1) events.push(message(seq));
		return { epoch: "e1", events, nextBeforeSeq: from > first ? from : null };
	};
}

test("pages back from the newest events and shows them oldest first", async () => {
	const asked: (number | undefined)[] = [];
	const stored = await loadStoredChat("s1", storedPages(5, asked));
	expect(asked).toEqual([undefined, 11, 9, 7]);
	expect([...(stored?.snapshot.items.keys() ?? [])]).toEqual([
		"m5",
		"m6",
		"m7",
		"m8",
		"m9",
		"m10",
		"m11",
		"m12",
	]);
	expect(stored?.truncated).toBe(false);
});

test("a chat longer than five pages keeps its newest part and is marked truncated", async () => {
	const stored = await loadStoredChat("s1", storedPages(0));
	expect(stored?.truncated).toBe(true);
	expect(stored?.snapshot.items.size).toBe(10);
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
