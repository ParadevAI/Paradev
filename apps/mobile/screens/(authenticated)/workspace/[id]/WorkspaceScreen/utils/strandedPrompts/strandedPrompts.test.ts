import { expect, test } from "bun:test";
import { strandedPrompts } from "./strandedPrompts";

const switched = {
	previous: "c1",
	next: "c2",
	nextIsChat: true,
	listed: true,
	previousListed: false,
	queued: true,
};

test("prompts queued under a chat the box did not list move to the chat it shows", () => {
	expect(strandedPrompts(switched)).toBe("move");
});

test("they go back to the composer when the box lists no chat to show", () => {
	expect(strandedPrompts({ ...switched, next: null })).toBe("return");
});

test("they go back to the composer when the box shows a terminal", () => {
	expect(strandedPrompts({ ...switched, nextIsChat: false })).toBe("return");
});

test("they stay while the box's list is unknown", () => {
	expect(strandedPrompts({ ...switched, listed: false })).toBeNull();
});

test("they stay under a session the box listed", () => {
	expect(strandedPrompts({ ...switched, previousListed: true })).toBeNull();
});

test("nothing moves when nothing was queued", () => {
	expect(strandedPrompts({ ...switched, queued: false })).toBeNull();
});
