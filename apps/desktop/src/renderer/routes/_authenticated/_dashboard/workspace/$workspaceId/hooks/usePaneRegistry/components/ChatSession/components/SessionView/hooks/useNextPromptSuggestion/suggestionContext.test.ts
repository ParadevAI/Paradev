import { describe, expect, test } from "bun:test";
import type { TurnGroup } from "@superset/chat/core";
import { suggestionContext } from "./suggestionContext";

const turn: TurnGroup = {
	turn: { id: "turn", status: "completed", startedAtMs: 1 },
	turnId: "turn",
	entries: [
		{
			kind: "item",
			item: {
				id: "user",
				startedAtMs: 1,
				kind: "user_message",
				content: [
					{ type: "text", text: "Why did it fail?" },
					{ type: "text", text: "internal metadata", hidden: true },
				],
			},
		},
		{
			kind: "item",
			item: {
				id: "agent",
				startedAtMs: 2,
				kind: "agent_message",
				text: "The mock is stale.",
			},
		},
		{
			kind: "item",
			item: {
				id: "child",
				startedAtMs: 3,
				kind: "agent_message",
				parentItemId: "tool",
				text: "Private subagent output.",
			},
		},
	],
};

describe("suggestion context", () => {
	test("uses the visible prompt and final top-level reply", () => {
		expect(suggestionContext(turn)).toEqual({
			userMessage: "Why did it fail?",
			assistantReply: "The mock is stale.",
		});
	});

	test("skips old responses when the latest prompt has no reply", () => {
		expect(
			suggestionContext({
				...turn,
				entries: [...turn.entries, ...turn.entries.slice(0, 1)],
			}),
		).toBeNull();
	});

	test("skips an interrupted turn", () => {
		expect(
			suggestionContext({
				...turn,
				turn: { id: "turn", startedAtMs: 1, status: "interrupted" },
			}),
		).toBeNull();
	});
});
