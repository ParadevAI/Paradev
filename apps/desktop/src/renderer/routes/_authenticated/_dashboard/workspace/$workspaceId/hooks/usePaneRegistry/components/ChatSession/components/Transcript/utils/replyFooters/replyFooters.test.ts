import { describe, expect, test } from "bun:test";
import type { Item } from "@superset/chat/protocol";
import type { TranscriptRow } from "../transcriptRows";
import { replyFooters } from "./replyFooters";

function item(
	id: string,
	kind: Item["kind"],
	groupStart = false,
): TranscriptRow {
	return {
		kind: "item",
		key: id,
		groupStart,
		item: { id, kind, startedAtMs: 0, completedAtMs: 1 } as Item,
	};
}

function working(turnId: string, running: boolean): TranscriptRow {
	return {
		kind: "working",
		key: `working:${turnId}`,
		groupStart: false,
		startedAtMs: 0,
		completedAtMs: running ? undefined : 1,
		running,
		stopped: false,
	};
}

describe("replyFooters", () => {
	test("puts the footer after the rows that follow the turn's last reply", () => {
		const rows = replyFooters([
			item("prompt-1", "user_message", true),
			working("t1", false),
			item("reply-1", "agent_message"),
			item("tool-1", "tool_call"),
			item("reply-2", "agent_message"),
			item("tool-2", "tool_call"),
			item("prompt-2", "user_message", true),
		]);
		expect(rows.map((row) => row.key)).toEqual([
			"prompt-1",
			"working:t1",
			"reply-1",
			"tool-1",
			"reply-2",
			"tool-2",
			"reply_footer:reply-2",
			"prompt-2",
		]);
		expect(rows[6]).toMatchObject({
			item: { id: "reply-2" },
			replyIds: ["reply-1", "reply-2"],
		});
	});

	test("keeps the footer under a reply that ends its turn", () => {
		const input = [
			item("prompt-1", "user_message", true),
			working("t1", false),
			item("tool-1", "tool_call"),
			item("reply-1", "agent_message"),
		];
		const rows = replyFooters(input);
		expect(rows.at(-1)).toMatchObject({
			kind: "reply_footer",
			replyIds: ["reply-1"],
			partial: false,
		});
	});

	test("gives a running turn no footer", () => {
		const input = [
			item("prompt-1", "user_message", true),
			working("t1", true),
			item("reply-1", "agent_message"),
			item("tool-1", "tool_call"),
		];
		const rows = replyFooters(input);
		expect(rows).toEqual(input);
	});
});

test("isolates turns and keeps one copy of each assistant id", () => {
	const rows = replyFooters([
		item("one", "agent_message", true),
		item("one", "agent_message"),
		item("r", "reasoning"),
		item("two", "agent_message"),
		item("tool", "tool_call", true),
		item("three", "agent_message", true),
	]);
	expect(
		rows
			.filter((row) => row.kind === "reply_footer")
			.map((row) => row.replyIds),
	).toEqual([["one", "two"], ["three"]]);
});

test("a stopped reply without a completion timestamp is partial", () => {
	const rows = replyFooters([
		{
			kind: "item",
			key: "reply",
			groupStart: true,
			item: {
				kind: "agent_message",
				id: "reply",
				startedAtMs: 0,
				text: "First part",
			},
		},
		{
			kind: "working",
			key: "working",
			groupStart: false,
			startedAtMs: 0,
			completedAtMs: 1,
			running: false,
			stopped: true,
		},
	]);
	expect(rows.at(-1)).toMatchObject({
		kind: "reply_footer",
		partial: true,
		replyIds: ["reply"],
	});
});

test("a replayed stop before the next prompt belongs to the preceding reply", () => {
	const rows = replyFooters([
		item("first", "agent_message", true),
		{
			kind: "turn_status",
			key: "stop",
			groupStart: true,
			turnId: "two",
			status: "interrupted",
			error: undefined,
			latest: false,
			userStop: "response",
		},
		item("next", "user_message"),
		item("second", "agent_message"),
	]);
	expect(
		rows
			.filter((row) => row.kind === "reply_footer")
			.map(({ replyIds, partial }) => ({ replyIds, partial })),
	).toEqual([
		{ replyIds: ["first"], partial: true },
		{ replyIds: ["second"], partial: false },
	]);
});
