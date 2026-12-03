import { describe, expect, test } from "bun:test";
import { layerProblems } from "./environment-image";

describe("layerProblems", () => {
	test("refuses a layer of 2 GB or more and an image of 15 GB or more", () => {
		expect(
			layerProblems({ layers: [{ size: 1.9e9 }, { size: 0.8e9 }] }),
		).toEqual([]);
		expect(layerProblems({ layers: [{ size: 1e9 }, { size: 2e9 }] })).toEqual([
			"layer 2 is 2.00 GB",
		]);
		expect(
			layerProblems({
				layers: Array.from({ length: 8 }, () => ({ size: 1.9e9 })),
			}),
		).toEqual(["the image is 15.20 GB"]);
	});
});
