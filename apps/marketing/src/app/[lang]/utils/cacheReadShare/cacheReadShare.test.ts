import { describe, expect, test } from "bun:test";
import { cacheReadShare } from "./cacheReadShare";

const split = (
	uncachedInput: number,
	cachedInput: number,
	cacheWrite5m = 0,
	cacheWrite1h = 0,
) => ({
	uncachedInput: String(uncachedInput),
	cachedInput: String(cachedInput),
	cacheWrite5m: String(cacheWrite5m),
	cacheWrite1h: String(cacheWrite1h),
});

describe("cacheReadShare", () => {
	test("is cache reads over all input, so output does not dilute it", () => {
		expect(cacheReadShare(split(20, 80))).toBe(0.8);
	});

	test("counts cache writes as input", () => {
		expect(cacheReadShare(split(10, 60, 20, 10))).toBe(0.6);
	});

	test("is zero with no input", () => {
		expect(cacheReadShare(split(0, 0))).toBe(0);
	});
});
