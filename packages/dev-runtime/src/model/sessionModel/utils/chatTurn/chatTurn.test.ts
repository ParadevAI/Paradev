import { describe, expect, test } from "bun:test";
import { CHAT_TURN } from "./chatTurn.ts";

describe("CHAT_TURN", () => {
	test("a Dev added to a group replies in the chat", () => {
		expect(
			CHAT_TURN.test(
				'## Added to the group\nChat: the group "Launch"\nAdded by: Ana',
			),
		).toBe(true);
	});

	test("a task's turn does not reply in the chat", () => {
		expect(CHAT_TURN.test("## Task comment\nTask: Ship it")).toBe(false);
	});
});
