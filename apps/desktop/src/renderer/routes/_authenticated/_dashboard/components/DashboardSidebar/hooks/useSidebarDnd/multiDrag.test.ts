import { describe, expect, it } from "bun:test";
import { gatherBlockAtDrop, withoutFollowers } from "./multiDrag";

describe("gatherBlockAtDrop", () => {
	it("moves the whole selection to the dragged row's landing slot", () => {
		// b was dragged from between a and c to below d.
		expect(
			gatherBlockAtDrop(["a", "c", "d", "b", "e"], "b", ["a", "b", "c"]),
		).toEqual(["d", "a", "b", "c", "e"]);
	});

	it("keeps the pre-drag order whichever row was grabbed", () => {
		expect(
			gatherBlockAtDrop(["c", "a", "x", "b"], "c", ["a", "b", "c"]),
		).toEqual(["a", "b", "c", "x"]);
	});

	it("adds rows that came from another list", () => {
		expect(gatherBlockAtDrop(["p", "b", "q"], "b", ["a", "b"])).toEqual([
			"p",
			"a",
			"b",
			"q",
		]);
	});
});

describe("withoutFollowers", () => {
	it("lifts out every block row but the dragged one", () => {
		expect(
			withoutFollowers(["a", "c", "d", "b"], "b", ["a", "b", "c"]),
		).toEqual(["d", "b"]);
	});
});
