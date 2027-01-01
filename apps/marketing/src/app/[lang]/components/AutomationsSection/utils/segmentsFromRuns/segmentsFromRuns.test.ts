import { expect, test } from "bun:test";
import { segmentsFromRuns } from "./segmentsFromRuns";

test("puts a gap before each run that does not follow the last one", () => {
	expect(
		segmentsFromRuns([
			[0, 2],
			[2, 1],
			[5, 3],
		]),
	).toEqual([
		["working", 2],
		["working", 1],
		["idle", 2],
		["working", 3],
	]);
});
