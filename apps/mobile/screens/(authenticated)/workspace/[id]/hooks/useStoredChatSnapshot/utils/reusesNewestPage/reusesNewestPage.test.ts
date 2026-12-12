import { expect, test } from "bun:test";
import { reusesNewestPage } from "./reusesNewestPage";

test("a newest page still being read is waited for", () => {
	expect(
		reusesNewestPage({ fetchStatus: "fetching", dataUpdatedAt: 0 }, 100),
	).toBe(true);
});

test("a newest page read since the screen opened is used", () => {
	expect(
		reusesNewestPage({ fetchStatus: "idle", dataUpdatedAt: 150 }, 100),
	).toBe(true);
});

test("a newest page read before the screen opened is not used", () => {
	expect(
		reusesNewestPage({ fetchStatus: "idle", dataUpdatedAt: 50 }, 100),
	).toBe(false);
});

test("with no newest read, the chat reads its own events", () => {
	expect(reusesNewestPage(undefined, 100)).toBe(false);
});
