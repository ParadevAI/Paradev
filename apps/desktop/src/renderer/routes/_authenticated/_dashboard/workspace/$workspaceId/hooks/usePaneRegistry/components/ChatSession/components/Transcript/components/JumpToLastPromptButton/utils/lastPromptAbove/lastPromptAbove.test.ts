import { expect, test } from "bun:test";
import type { OutboxEntry } from "@superset/chat/core";
import type { TranscriptRow } from "../../../../utils/transcriptRows";
import { lastPromptAbove } from "./lastPromptAbove";

function itemRow(id: string, kind: "user_message" | "agent_message") {
	return {
		kind: "item",
		key: id,
		groupStart: kind === "user_message",
		item: { id, kind, startedAtMs: 1, content: [] },
	} as TranscriptRow;
}

function queuedRow(clientId: string): TranscriptRow {
	return {
		kind: "outbox",
		key: clientId,
		groupStart: true,
		entry: { clientId, content: [], state: "queued" } as unknown as OutboxEntry,
	};
}

const ROWS = [
	itemRow("prompt-1", "user_message"),
	itemRow("reply-1", "agent_message"),
	itemRow("prompt-2", "user_message"),
	itemRow("reply-2a", "agent_message"),
	itemRow("reply-2b", "agent_message"),
];

test("names the newest sent prompt once the reader sees only its reply", () => {
	expect(lastPromptAbove(ROWS, ["reply-2a", "reply-2b"])).toBe("prompt-2");
	expect(lastPromptAbove([...ROWS, queuedRow("queued")], ["reply-2b"])).toBe(
		"prompt-2",
	);
});

test("names nothing while the prompt is in view or below the reader", () => {
	expect(lastPromptAbove(ROWS, ["prompt-2", "reply-2a"])).toBeNull();
	expect(lastPromptAbove(ROWS, ["prompt-1", "reply-1"])).toBeNull();
	expect(lastPromptAbove(ROWS, [])).toBeNull();
	expect(
		lastPromptAbove([itemRow("reply-1", "agent_message")], ["reply-1"]),
	).toBeNull();
});
