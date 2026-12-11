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

test("pages back from the newest events, oldest first, and says when it stopped short", async () => {
	const asked: (number | undefined)[] = [];
	const pages = (stop: number) => async (beforeSeq: number | undefined) => {
		asked.push(beforeSeq);
		const top = beforeSeq ?? 13;
		const from = Math.max(1, top - 2);
		const events = [];
		for (let seq = from; seq < top; seq += 1) events.push(message(seq));
		return {
			epoch: "e1",
			events,
			nextBeforeSeq: from > stop ? from : null,
		} satisfies StoredEventsPage;
	};

	const whole = await loadStoredChat("s1", pages(5));
	expect(whole?.truncated).toBe(false);
	expect([...(whole?.snapshot.items.keys() ?? [])]).toEqual([
		"m5",
		"m6",
		"m7",
		"m8",
		"m9",
		"m10",
		"m11",
		"m12",
	]);
	expect(asked).toEqual([undefined, 11, 9, 7]);

	const long = await loadStoredChat("s1", pages(0));
	expect(long?.truncated).toBe(true);
	expect(long?.snapshot.items.size).toBe(10);

	expect(
		await loadStoredChat("s1", async () => ({
			epoch: null,
			events: [],
			nextBeforeSeq: null,
		})),
	).toBeNull();
});
