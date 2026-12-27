import { describe, expect, test } from "bun:test";
import { buildFrameStrip } from "./WaveSpinner";

function frameThirds(columns: number) {
	const svg = decodeURIComponent(
		buildFrameStrip(columns).slice('url("data:image/svg+xml,'.length, -2),
	);
	const frameSize = columns * 4 - 1;
	const frames = Array.from({ length: 24 }, () =>
		Array<number>(columns * columns).fill(0),
	);
	for (const [, x, y, opacity] of svg.matchAll(
		/x="(\d+)" y="(\d+)".*?fill-opacity="([\d.]+)"/g,
	)) {
		const frame = Math.floor(Number(x) / frameSize);
		const column = (Number(x) % frameSize) / 4;
		const row = Number(y) / 4;
		const cells = frames[frame];
		if (cells) cells[row * columns + column] = Math.round(Number(opacity) * 3);
	}
	return frames.map((cells) => cells.join(""));
}

describe("buildFrameStrip", () => {
	// Per-cell opacity of the old per-cell `wave-cell` animation, read from
	// Chromium at the middle of each 50 ms frame.
	test("matches the old per-cell wave frame by frame", () => {
		expect(frameThirds(3)).toEqual([
			"000000000",
			"100000000",
			"200000000",
			"310100000",
			"320200000",
			"331310100",
			"332320200",
			"333331310",
			"333332320",
			"333333331",
			"333333332",
			"333333333",
			"233333333",
			"133333333",
			"023233333",
			"013133333",
			"002023233",
			"001013133",
			"000002023",
			"000001013",
			"000000002",
			"000000001",
			"000000000",
			"000000000",
		]);
	});
});
