import { expect, test } from "bun:test";
import { failedCreateOutcome } from "./failedCreateOutcome";

test.each([
	[true, false, true, "created"],
	[true, false, false, "retrySameIds"],
	[false, true, false, "retrySameIds"],
	[false, false, false, "retryNewIds"],
] as const)("transport %p, reused %p, listed %p: %s", (transport, reused, listed, outcome) => {
	expect(failedCreateOutcome({ transport, reused, listed })).toBe(outcome);
});
