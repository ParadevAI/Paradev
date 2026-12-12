import { expect, test } from "bun:test";
import {
	REVEAL_MAX_HIDDEN_MS,
	REVEAL_QUIET_MS,
	revealDelay,
} from "./conversation-reveal";

test("a list that grew is shown after a quiet moment", () => {
	expect(revealDelay({ now: 1_100, firstLayoutAt: 1_000 })).toBe(
		REVEAL_QUIET_MS,
	);
});

test("a list that keeps growing is shown once it was hidden for the longest wait", () => {
	expect(
		revealDelay({ now: 1_000 + REVEAL_MAX_HIDDEN_MS, firstLayoutAt: 1_000 }),
	).toBe(0);
});
