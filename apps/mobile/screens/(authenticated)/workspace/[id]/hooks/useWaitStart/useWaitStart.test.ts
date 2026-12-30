import { expect, test } from "bun:test";
import { nextWaitStart } from "./useWaitStart";

test("the view that takes over a wait keeps its start", () => {
	expect(nextWaitStart({ startedAt: 5_000, leftAt: null }, 4_000, 20_000)).toBe(
		5_000,
	);
	expect(
		nextWaitStart({ startedAt: 5_000, leftAt: 19_900 }, 4_000, 20_000),
	).toBe(5_000);
});

test("a wait after content showed is a new one", () => {
	expect(
		nextWaitStart({ startedAt: 5_000, leftAt: 6_000 }, 4_000, 90_000),
	).toBe(90_000);
});

test("a switch to another chat starts a new wait", () => {
	expect(
		nextWaitStart({ startedAt: 5_000, leftAt: null }, 20_000, 20_000),
	).toBe(20_000);
});
