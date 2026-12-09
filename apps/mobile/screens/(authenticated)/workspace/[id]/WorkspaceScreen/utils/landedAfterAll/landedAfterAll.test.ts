import { expect, test } from "bun:test";
import { landedAfterAll } from "./landedAfterAll";

test.each([
	["hi", ""],
	["hi\n\nand also this", "and also this"],
])("returned %p keeps %p in the composer", (text, draft) => {
	const launch = { prompt: "hi", sessionId: "s" };
	expect(landedAfterAll({ text, launch })).toEqual({ launch, draft });
});
