import { expect, test } from "bun:test";
import { strandedPrompts } from "./strandedPrompts";

const leftUnlisted = {
	previous: "c1",
	next: "c2",
	previousListed: false,
	queued: true,
	launch: false,
};

test("prompts under a session the box did not list go back to the composer", () => {
	expect(strandedPrompts(leftUnlisted)).toBe(true);
});

test("they also come back when the screen shows no session", () => {
	expect(strandedPrompts({ ...leftUnlisted, next: null })).toBe(true);
});

test("a launch's prompts are left to the launch", () => {
	expect(strandedPrompts({ ...leftUnlisted, launch: true })).toBe(false);
});

test("they stay under a session the box listed", () => {
	expect(strandedPrompts({ ...leftUnlisted, previousListed: true })).toBe(
		false,
	);
});

test("they stay under the session still shown", () => {
	expect(strandedPrompts({ ...leftUnlisted, next: "c1" })).toBe(false);
});

test("nothing comes back when nothing was queued", () => {
	expect(strandedPrompts({ ...leftUnlisted, queued: false })).toBe(false);
});
