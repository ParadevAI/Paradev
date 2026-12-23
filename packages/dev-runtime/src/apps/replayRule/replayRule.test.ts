import { expect, test } from "bun:test";
import { mayHaveRunText, replayRule } from "./replayRule.ts";

test("a read-only tool is called again", () => {
	expect(replayRule({ readOnlyHint: true })).toBe("replay");
});

test("an idempotent tool is called again", () => {
	expect(replayRule({ readOnlyHint: false, idempotentHint: true })).toBe(
		"replay",
	);
});

test("a tool with neither hint may have run, and the model is told to check that call", () => {
	expect(replayRule({ readOnlyHint: false, destructiveHint: true })).toBe(
		"may_have_run",
	);
	expect(mayHaveRunText("call-7")).toBe(
		"The tool call call-7 stopped before it gave a result. It may have run. Check if it did before you call the tool again.",
	);
});

test("a tool without annotations may have run", () => {
	expect(replayRule(undefined)).toBe("may_have_run");
});
