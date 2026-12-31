import { expect, test } from "bun:test";
import type { DurableEvent } from "@superset/chat/protocol";
import { outlineEvents } from "./outlineEvents";

function stored(seq: number, item: Record<string, unknown>) {
	return {
		seq,
		event: {
			type: "item",
			turnId: "t1",
			item: { id: `i${seq}`, startedAtMs: seq, ...item },
		} as DurableEvent,
	};
}

const call = {
	kind: "tool_call",
	title: "Read a.ts",
	toolKind: "read",
	toolName: "Read",
	status: "completed",
	content: [{ type: "text", text: "file text" }],
	rawInput: { path: "a.ts" },
	rawOutput: { text: "file text" },
};

test("a tool call loses its body and keeps its place; other events are unchanged", () => {
	const message = stored(1, { kind: "agent_message", text: "hello" });
	const turn = {
		seq: 2,
		event: {
			type: "turn",
			turn: { id: "t1", status: "completed", startedAtMs: 1 },
		} as DurableEvent,
	};
	const { rawInput: _in, rawOutput: _out, ...row } = call;

	expect(outlineEvents([message, turn, stored(3, call)])).toEqual([
		message,
		turn,
		stored(3, { ...row, content: [], bodyOmitted: true }),
	]);
});

test("an MCP call that failed still shows as failed", () => {
	const [outlined] = outlineEvents([
		stored(1, {
			...call,
			toolName: "mcp__linear__get_issue",
			content: [],
			rawOutput: { isError: true, content: [] },
		}),
	]);
	expect(outlined?.event).toMatchObject({
		item: { status: "failed", bodyOmitted: true },
	});
});

test("a tool call of an unknown shape is left as it is", () => {
	const odd = stored(1, { kind: "tool_call", detail: "from a newer host" });
	expect(outlineEvents([odd])).toEqual([odd]);
});

test("each event keeps the state it was recorded with", () => {
	const statuses = outlineEvents([
		stored(1, { ...call, id: "c1", status: "running" }),
		stored(2, { ...call, id: "c1", status: "completed" }),
	]).map(({ event }) => event.type === "item" && event.item.status);
	expect(statuses).toEqual(["running", "completed"]);
});
