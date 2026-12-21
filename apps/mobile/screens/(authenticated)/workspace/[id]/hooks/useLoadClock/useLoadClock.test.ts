import { expect, test } from "bun:test";
import { nextLoadClock } from "./useLoadClock";

test("the chat the screen picks keeps the time the screen opened", () => {
	expect(nextLoadClock({ key: null, at: 1_000 }, "chat-a", 1_400)).toEqual({
		key: "chat-a",
		at: 1_000,
	});
});

test("a switch to another chat starts again", () => {
	expect(nextLoadClock({ key: "chat-a", at: 1_000 }, "chat-b", 1_400)).toEqual({
		key: "chat-b",
		at: 1_400,
	});
});
