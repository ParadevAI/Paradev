import { describe, expect, test } from "bun:test";
import { PARTS, partOf } from "./split-parts";

describe("partOf", () => {
	test("puts a package in the same part every time, and spreads packages over every part", () => {
		const paths = Array.from(
			{ length: 400 },
			(_, i) => `./node_modules/package-${i}`,
		);
		expect(paths.map(partOf)).toEqual(paths.map(partOf));
		const counts = Array.from(
			{ length: PARTS },
			(_, i) => paths.filter((p) => partOf(p) === i + 1).length,
		);
		expect(Math.min(...counts)).toBeGreaterThan(70);
	});
});
