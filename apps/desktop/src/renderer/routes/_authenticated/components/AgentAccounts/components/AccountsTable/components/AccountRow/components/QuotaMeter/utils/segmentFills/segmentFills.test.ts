import { describe, expect, test } from "bun:test";
import { segmentFills } from "./segmentFills";

describe("segmentFills", () => {
	test("leaves the unused share of the last segment empty", () => {
		const fills = segmentFills(93, 7);
		expect(fills.slice(0, 6)).toEqual([1, 1, 1, 1, 1, 1]);
		expect(fills[6]).toBeCloseTo(0.51);
	});

	test("shows a small share instead of an empty meter", () => {
		const fills = segmentFills(7, 7);
		expect(fills[0]).toBeCloseTo(0.49);
		expect(fills.slice(1)).toEqual([0, 0, 0, 0, 0, 0]);
	});

	test("fills every segment at the limit and none at zero", () => {
		expect(segmentFills(100, 7)).toEqual([1, 1, 1, 1, 1, 1, 1]);
		expect(segmentFills(0, 7)).toEqual([0, 0, 0, 0, 0, 0, 0]);
	});
});
