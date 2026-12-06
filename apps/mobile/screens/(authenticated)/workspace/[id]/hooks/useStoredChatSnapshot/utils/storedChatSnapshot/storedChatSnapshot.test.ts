import { expect, test } from "bun:test";
import { displayText } from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { storedChatSnapshot } from "./storedChatSnapshot";

function message(seq: number, id: string, text: string) {
	return {
		seq,
		event: {
			type: "item",
			turnId: "t1",
			item: { id, kind: "agent_message", text, startedAtMs: seq },
		} as DurableEvent,
	};
}

test("builds the stored page in order, at the epoch it was stored under", () => {
	const snapshot = storedChatSnapshot("s1", "e1", [
		message(1, "a", "first"),
		message(2, "b", "second"),
	]);

	expect([...(snapshot?.items.keys() ?? [])]).toEqual(["a", "b"]);
	expect(snapshot && displayText(snapshot, "b")).toBe("second");
	expect(snapshot?.cursor).toEqual({ epoch: "e1", seq: 2 });
});

test("is null when the database holds nothing for the chat", () => {
	expect(storedChatSnapshot("s1", null, [])).toBeNull();
	expect(storedChatSnapshot("s1", "e1", [])).toBeNull();
});
