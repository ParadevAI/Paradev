import { expect, test } from "bun:test";
import { nextLoadClock } from "./useLoadClock";

const now = () => ({ at: 1_400, mark: 440 });

test("the chat the screen picks keeps the time the screen opened", () => {
	expect(
		nextLoadClock(
			{ key: null, at: 1_000, mark: 40, startedFrom: "press" },
			"chat-a",
			now,
		),
	).toEqual({ key: "chat-a", at: 1_000, mark: 40, startedFrom: "press" });
});

test("a switch to another chat starts again", () => {
	expect(
		nextLoadClock(
			{ key: "chat-a", at: 1_000, mark: 40, startedFrom: "press" },
			"chat-b",
			now,
		),
	).toEqual({ key: "chat-b", at: 1_400, mark: 440, startedFrom: "switch" });
});
