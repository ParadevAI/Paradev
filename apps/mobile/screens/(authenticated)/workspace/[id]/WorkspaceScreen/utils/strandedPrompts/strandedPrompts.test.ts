import { expect, test } from "bun:test";
import { strandedPrompts } from "./strandedPrompts";

const pickedFallBack = {
	previous: "c1",
	next: "c2",
	previousListed: false,
	queued: true,
	launch: false,
	picked: true,
	previousIsChat: true,
	fellBack: true,
	nextIsChat: true,
};

test("prompts under a chat the screen picked move to the chat it falls back to", () => {
	expect(strandedPrompts(pickedFallBack)).toBe("move");
});

test("a remembered or chosen chat's prompts go back to the composer", () => {
	expect(strandedPrompts({ ...pickedFallBack, picked: false })).toBe("return");
});

test("a terminal's queue goes back to the composer, never to a chat", () => {
	expect(
		strandedPrompts({
			...pickedFallBack,
			picked: false,
			previousIsChat: false,
		}),
	).toBe("return");
});

test("an unlisted session the user switched away from does not move", () => {
	expect(strandedPrompts({ ...pickedFallBack, fellBack: false })).toBe(
		"return",
	);
});

test("prompts go back to the composer when the box shows no chat", () => {
	expect(strandedPrompts({ ...pickedFallBack, nextIsChat: false })).toBe(
		"return",
	);
});

test("a launch's prompts are left to the launch", () => {
	expect(strandedPrompts({ ...pickedFallBack, launch: true })).toBeNull();
});

test("they stay under a session the box listed", () => {
	expect(
		strandedPrompts({ ...pickedFallBack, previousListed: true }),
	).toBeNull();
});

test("nothing moves when nothing was queued", () => {
	expect(strandedPrompts({ ...pickedFallBack, queued: false })).toBeNull();
});
