import { expect, test } from "bun:test";
import { MAX_MERGED_CHARS, mergeTextChunks } from "./mergeTextChunks";

const chunk = (
	sessionUpdate: string,
	text: string,
	extra: Record<string, unknown> = {},
) => ({ sessionUpdate, content: { type: "text", text }, ...extra });
const said = (text: string, extra?: Record<string, unknown>) =>
	chunk("agent_message_chunk", text, extra);

test("a stretch of deltas becomes one, and a thought or a tool call between keeps its place", () => {
	const tool = { sessionUpdate: "tool_call", toolCallId: "c1" };
	expect(
		mergeTextChunks([
			chunk("agent_thought_chunk", "Look "),
			chunk("agent_thought_chunk", "first."),
			said("Read"),
			said("ing."),
			tool,
			said("Done."),
		]),
	).toEqual([
		chunk("agent_thought_chunk", "Look first."),
		said("Reading."),
		tool,
		said("Done."),
	]);
});

test("deltas of two messages, or with other metadata, are not merged", () => {
	const updates = [
		said("a", { messageId: "m1" }),
		said("b", { messageId: "m2" }),
		said("c", { messageId: "m2", _meta: { model: "x" } }),
	];
	expect(mergeTextChunks(updates)).toEqual(updates);
});

test("what a person wrote and what is not text stay as they came", () => {
	const image = {
		sessionUpdate: "agent_message_chunk",
		content: { type: "image", data: "x" },
	};
	const updates = [
		chunk("user_message_chunk", "a"),
		chunk("user_message_chunk", "b"),
		image,
		image,
	];
	expect(mergeTextChunks(updates)).toEqual(updates);
});

test("a merged delta stops growing at the size a row can hold", () => {
	const half = "x".repeat(MAX_MERGED_CHARS / 2);
	expect(mergeTextChunks([said(half), said(half), said("y")])).toEqual([
		said(half + half),
		said("y"),
	]);
});
