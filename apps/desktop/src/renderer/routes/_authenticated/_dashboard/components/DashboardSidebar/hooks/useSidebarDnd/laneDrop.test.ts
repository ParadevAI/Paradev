import { describe, expect, test } from "bun:test";
import { laneRowPosition } from "./laneDrop";

describe("laneRowPosition", () => {
	test("a row from another list lands on the side its centre is on", () => {
		expect(
			laneRowPosition({ fromIndex: -1, toIndex: 2, isBelowTarget: false }),
		).toBe("before");
		expect(
			laneRowPosition({ fromIndex: -1, toIndex: 2, isBelowTarget: true }),
		).toBe("after");
	});

	test("a row of the same lane takes the target's place", () => {
		expect(
			laneRowPosition({ fromIndex: 0, toIndex: 2, isBelowTarget: false }),
		).toBe("after");
		expect(
			laneRowPosition({ fromIndex: 3, toIndex: 1, isBelowTarget: true }),
		).toBe("before");
	});
});
