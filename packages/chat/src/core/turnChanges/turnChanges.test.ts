import { expect, test } from "bun:test";
import { turnChangeTotals } from "./turnChanges";

test("a turn's totals count every file, and a binary one adds no lines", () => {
	expect(
		turnChangeTotals({
			files: [
				{ additions: 4, deletions: 1 },
				{ additions: null, deletions: null },
			],
		}),
	).toEqual({ changedCount: 2, additions: 4, deletions: 1 });
});

test("a turn with no snapshot or no changed file has nothing to show", () => {
	expect(turnChangeTotals(undefined)).toBeNull();
	expect(turnChangeTotals(null)).toBeNull();
	expect(turnChangeTotals({ files: [] })).toBeNull();
});
