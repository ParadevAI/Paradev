import { describe, expect, test } from "bun:test";
import { encodeWithinBytes, fitWithinEdge, type ImageSize } from "./fitSize";

describe("fitWithinEdge", () => {
	test("leaves an image that is already inside the cap", () => {
		expect(fitWithinEdge({ width: 2000, height: 1200 }, 2000)).toBeNull();
	});

	test("scales the longer edge to the cap and keeps the aspect ratio", () => {
		expect(fitWithinEdge({ width: 4032, height: 3024 }, 2000)).toEqual({
			width: 2000,
			height: 1500,
		});
		expect(fitWithinEdge({ width: 1290, height: 2796 }, 2000)).toEqual({
			width: 923,
			height: 2000,
		});
	});
});

describe("encodeWithinBytes", () => {
	const bytesPerPixel = (ratio: number) => (size: ImageSize) =>
		Promise.resolve({ ...size, size: size.width * size.height * ratio });

	test("keeps the first encode when it is inside the cap", async () => {
		const discarded: ImageSize[] = [];
		const encoded = await encodeWithinBytes(
			{ width: 100, height: 100 },
			bytesPerPixel(1),
			(attempt) => discarded.push(attempt),
			10_000,
		);

		expect(encoded).toMatchObject({ width: 100, height: 100 });
		expect(discarded).toEqual([]);
	});

	test("shrinks until the encode fits and discards what it replaced", async () => {
		const discarded: ImageSize[] = [];
		const encoded = await encodeWithinBytes(
			{ width: 2000, height: 1000 },
			bytesPerPixel(4),
			(attempt) => discarded.push(attempt),
			2_000_000,
		);

		expect(encoded.size).toBeLessThanOrEqual(2_000_000);
		expect(encoded.width / encoded.height).toBeCloseTo(2, 1);
		expect(discarded).toEqual([
			expect.objectContaining({ width: 2000, height: 1000 }),
		]);
	});

	test("gives the last attempt when the encode never fits", async () => {
		let attempts = 0;
		const encoded = await encodeWithinBytes(
			{ width: 2000, height: 2000 },
			(size) => {
				attempts += 1;
				return Promise.resolve({ ...size, size: 5_000 });
			},
			() => {},
			1_000,
		);

		expect(attempts).toBe(4);
		expect(encoded.width).toBeLessThan(2000);
	});
});
