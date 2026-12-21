import { expect, test } from "bun:test";
import { PLATFORM_PROMPT } from "./platform.ts";

test("the Dev is told to search past chats for an earlier discussion, and that what it finds is for this turn", () => {
	expect(PLATFORM_PROMPT).toContain(
		"- When someone refers to an earlier discussion or decision you don't have, search your past chats with `search_chats`",
	);
	expect(PLATFORM_PROMPT).toContain(
		"What you find is for this turn only: to keep something, save it as an owner note, on a task or in a file.",
	);
});
