import { expect, test } from "bun:test";
import { landedAfterAll } from "./landedAfterAll";

const launch = { prompt: "hi", sessionId: "s" };

test.each([
	["hi", "hi", ""],
	["hi\n\nand also this", "hi\n\nand also this", "and also this"],
	["hi", "hi, plus what I typed since", null],
])("returned %p, typed %p: composer gets %p", (text, typed, draft) => {
	expect(landedAfterAll({ text, launch }, typed)).toEqual({ launch, draft });
});
