import { describe, expect, test } from "bun:test";
import { formatStarFloor } from "./formatStarFloor";

describe("formatStarFloor", () => {
	test("rounds down to whole thousands", () => {
		expect(formatStarFloor(17_982)).toBe("17k+");
	});

	test("falls back when the count is unavailable", () => {
		expect(formatStarFloor(null)).toBe("17k+");
	});
});
