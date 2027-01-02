import { expect, test } from "bun:test";
import { MAX_RESULT_BYTES, mostThatFits, resultBytes } from "./tool-result";

test("returns the most rows that fit, and one row when even that is too large", () => {
	const rows = (size: number) =>
		Array.from({ length: 300 }, () => "x".repeat(size));
	const first = (size: number) => (count: number) => rows(size).slice(0, count);

	const fits = mostThatFits(300, first(1000));
	expect(resultBytes(first(1000)(fits))).toBeLessThanOrEqual(MAX_RESULT_BYTES);
	expect(resultBytes(first(1000)(fits + 1))).toBeGreaterThan(MAX_RESULT_BYTES);
	expect(mostThatFits(300, first(1))).toBe(300);
	expect(mostThatFits(300, first(MAX_RESULT_BYTES))).toBe(1);
});
