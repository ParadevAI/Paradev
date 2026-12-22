import { describe, expect, it } from "bun:test";
import {
	applyLogEnvelope,
	EMPTY_LOG_TURN,
	joinLogTurns,
	type LogEnvelope,
	type LogItem,
	logTurnPage,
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
				{ kind: "thought", text: "Checking the tests", id: "r1" },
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
				{ kind: "text", text: "All good", id: "m1" },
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

describe("logTurnPage", () => {
	const started = (id: string): LogEnvelope => ({
		event: { type: "turn", turn: { id, status: "running" } },
	});

	it("says whether the turn did more before the page", () => {
		const startsBefore = (envelopes: LogEnvelope[]) =>
			logTurnPage("t1", envelopes).startsBefore;
		expect(startsBefore([item("t1", bash("running"))])).toBe(true);
		expect(startsBefore([started("t1"), item("t1", bash("running"))])).toBe(
			false,
		);
		expect(startsBefore([started("t0"), item("t0", bash("running"))])).toBe(
			false,
		);
	});

	it("goes in front of what is there, and does not take a tool call back to an earlier state", () => {
		const page = logTurnPage("t1", [
			item("t1", { id: "r1", kind: "reasoning", text: "Checking the tests" }),
			item("t1", bash("running")),
		]);
		const joined = joinLogTurns(
			page.seen,
			apply([
				item("t1", bash("completed")),
				item("t1", { id: "m1", kind: "agent_message", text: "All good" }),
			]),
		);
		expect(logTurnStream(joined, "more")).toMatchObject({
			older: "more",
			blocks: [
				{ id: "r1" },
				{ id: "call_1", status: "completed" },
				{ id: "m1" },
			],
		});
	});
});
