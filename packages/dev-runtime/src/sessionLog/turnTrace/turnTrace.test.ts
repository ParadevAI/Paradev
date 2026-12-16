import { expect, test } from "bun:test";
import type { TranscriptRow } from "../sessionLog/sessionLog.ts";
import { readTurnTrace, TRACE_BYTES_MAX, turnTraceOf } from "./turnTrace.ts";

const STARTED = Date.UTC(2026, 11, 16, 12);
const at = (ms: number) => new Date(STARTED + ms).toISOString();

const assistant = (id: string, ms: number, content: unknown[]) => ({
	type: "message",
	id,
	parentId: null,
	timestamp: at(ms),
	message: { role: "assistant", model: "claude-sonnet-5-5", content },
});

const toolResult = (
	id: string,
	ms: number,
	toolCallId: string,
	text: string,
) => ({
	type: "message",
	id,
	parentId: null,
	timestamp: at(ms),
	message: {
		role: "toolResult",
		toolCallId,
		toolName: "bash",
		content: [{ type: "text", text }],
		isError: false,
	},
});

const rows = (stepKey: string, entries: unknown[], from = 1): TranscriptRow[] =>
	entries.map((entry, i) => ({ seq: from + i, stepKey, entry }));

test("a turn's entries map to the trace a box turn reports", async () => {
	const log = {
		read: async () => [
			...rows("other-turn:0:1:0", [
				assistant("x", 0, [{ type: "text", text: "not this turn" }]),
			]),
			...rows(
				"t1:0:1:0",
				[
					{
						type: "model_change",
						id: "m",
						provider: "anthropic",
						modelId: "x",
					},
					assistant("a1", 100, [
						{ type: "thinking", thinking: "Look " },
						{ type: "thinking", thinking: "first." },
						{
							type: "toolCall",
							id: "call-1",
							name: "bash",
							arguments: { command: "ls" },
						},
					]),
					toolResult("r1", 900, "call-1", "a.txt"),
				],
				2,
			),
			...rows(
				"t1:1:1:0",
				[assistant("a2", 1_000, [{ type: "text", text: "Done." }])],
				5,
			),
		],
	};
	expect(await readTurnTrace(log, { id: "t1", startedAtMs: STARTED })).toEqual({
		model: "claude-sonnet-5-5",
		updates: [
			{
				sessionUpdate: "agent_thought_chunk",
				content: { type: "text", text: "Look first." },
			},
			{
				sessionUpdate: "tool_call",
				toolCallId: "call-1",
				title: "bash ls",
				kind: "execute",
				status: "in_progress",
				rawInput: { command: "ls" },
				_meta: { "dev/tool": "bash", "dev/at": 100 },
			},
			{
				sessionUpdate: "tool_call_update",
				toolCallId: "call-1",
				status: "completed",
				content: [
					{ type: "content", content: { type: "text", text: "a.txt" } },
				],
				_meta: { "dev/at": 900 },
			},
			{
				sessionUpdate: "agent_message_chunk",
				content: { type: "text", text: "Done." },
			},
		],
	});
});

test("an entry a retried step wrote again appears once", () => {
	const answer = assistant("a1", 0, [{ type: "text", text: "Hi." }]);
	expect(
		turnTraceOf(
			[...rows("t1:0:1:0", [answer]), ...rows("t1:0:2:0", [answer], 2)],
			{ id: "t1", startedAtMs: STARTED },
		)?.updates,
	).toEqual([
		{
			sessionUpdate: "agent_message_chunk",
			content: { type: "text", text: "Hi." },
		},
	]);
});

test("a log with nothing of the turn gives no trace", () => {
	expect(turnTraceOf([], { id: "t1", startedAtMs: null })).toBeNull();
});

test("a trace past its size keeps what fits and says it was cut", () => {
	const calls = Array.from({ length: 100 }, (_, i) =>
		toolResult(`r${i}`, i, `call-${i}`, "x".repeat(3_000)),
	);
	const trace = turnTraceOf(rows("t1:0:1:0", calls), {
		id: "t1",
		startedAtMs: STARTED,
	});
	expect(trace?.truncated).toBe(true);
	expect(JSON.stringify(trace?.updates).length).toBeLessThanOrEqual(
		TRACE_BYTES_MAX,
	);
});
