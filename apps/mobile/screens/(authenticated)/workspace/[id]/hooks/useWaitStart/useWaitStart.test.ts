import { expect, test } from "bun:test";
import { nextWaitStart } from "./useWaitStart";

const last = { startedAt: 5_000, leftAt: null, drawn: true };

test("the view that takes over a wait keeps its start", () => {
	expect(nextWaitStart(last, 4_000, 20_000).startedAt).toBe(5_000);
	expect(
		nextWaitStart({ ...last, leftAt: 19_900 }, 4_000, 20_000).startedAt,
	).toBe(5_000);
});

test("a hand-over before the loader showed still has to fade it in", () => {
	expect(nextWaitStart(last, 4_000, 20_000).drawn).toBe(true);
	expect(nextWaitStart({ ...last, drawn: false }, 4_000, 5_200).drawn).toBe(
		false,
	);
});

test("a wait after content showed is a new one", () => {
	expect(nextWaitStart({ ...last, leftAt: 6_000 }, 4_000, 90_000)).toEqual({
		startedAt: 90_000,
		drawn: false,
	});
});

test("a switch to another chat starts a new wait", () => {
	expect(nextWaitStart(last, 20_000, 20_000)).toEqual({
		startedAt: 20_000,
		drawn: false,
	});
});
