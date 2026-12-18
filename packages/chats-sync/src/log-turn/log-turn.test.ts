import { describe, expect, it } from "bun:test";
import {
	applyLogEnvelope,
	EMPTY_LOG_TURN,
	type LogEnvelope,
	type LogItem,
	logTurnStream,
} from "./log-turn.ts";

const item = (turnId: string, value: LogItem): LogEnvelope => ({
	event: { type: "item", turnId, item: value },
});

const bash = (status: string, extra: Partial<LogItem> = {}): LogItem => ({
	id: "call_1",
	kind: "tool_call",
	title: "bun test",
	toolKind: "execute",
	toolName: "bash",
	status,
	content: [],
	rawInput: { command: "bun test" },
	...extra,
});

const apply = (envelopes: LogEnvelope[], turnId = "t1") =>
	envelopes.reduce(
		(state, envelope) => applyLogEnvelope(state, turnId, envelope),
		EMPTY_LOG_TURN,
	);

describe("logTurnStream", () => {
	it("shows the turn's text, thinking and tool calls in the order they came", () => {
		const state = apply([
			item("t1", { id: "r1", kind: "reasoning", text: "Checking the tests" }),
			item("t1", bash("running")),
			item("t1", { id: "m1", kind: "agent_message", text: "All good" }),
		]);
		expect(logTurnStream(state)).toEqual({
			inTurn: true,
			blocks: [
				{ kind: "thought", text: "Checking the tests" },
				{
					kind: "tool",
					id: "call_1",
					title: "bun test",
					toolKind: "execute",
					status: "in_progress",
					input: { command: "bun test" },
					output: "",
					ask: null,
					name: "bash",
				},
				{ kind: "text", text: "All good" },
			],
		});
	});

	it("updates a tool call in place when it ends, and a repeated event changes nothing", () => {
		const done = item(
			"t1",
			bash("completed", {
				content: [{ type: "terminal", output: "12 pass" }],
			}),
		);
		const state = apply([item("t1", bash("running")), done, done]);
		expect(logTurnStream(state).blocks).toMatchObject([
			{ kind: "tool", status: "completed", output: "12 pass" },
		]);
	});

	it("leaves out other turns, a helper's nested items, and the prompt", () => {
		const state = apply([
			item("t0", bash("completed")),
			item("t1", { id: "u1", kind: "user_message" }),
			item("t1", {
				id: "m2",
				kind: "agent_message",
				text: "nested",
				parentItemId: "call_9",
			}),
		]);
		expect(logTurnStream(state).blocks).toEqual([]);
	});

	it("starts over on a reset, as the log sends everything again", () => {
		const state = apply([
			item("t1", bash("running")),
			{ reset: { reason: "epoch_changed" } },
		]);
		expect(state).toBe(EMPTY_LOG_TURN);
	});
});
