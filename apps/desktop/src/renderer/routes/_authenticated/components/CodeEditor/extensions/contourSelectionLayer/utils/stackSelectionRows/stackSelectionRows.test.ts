import { expect, test } from "bun:test";
import { stackSelectionRows } from "./stackSelectionRows";

const bottoms = (rects: { top: number; height: number }[]) =>
	rects.map((rect) => [rect.top, rect.top + rect.height]);

test("a single row grows to one line cell, centered", () => {
	expect(bottoms(stackSelectionRows([{ top: 102, height: 16 }], 20))).toEqual([
		[100, 120],
	]);
});

test("wrapped rows around a tall middle rect abut without overlap", () => {
	const rows = stackSelectionRows(
		[
			{ top: 102, height: 16 },
			{ top: 118, height: 44 },
			{ top: 162, height: 16 },
		],
		20,
	);
	expect(bottoms(rows)).toEqual([
		[100, 120],
		[120, 162],
		[162, 180],
	]);
});

test("two wrapped rows that meet in the middle do not overlap", () => {
	const rows = stackSelectionRows(
		[
			{ top: 102, height: 18 },
			{ top: 120, height: 18 },
		],
		20,
	);
	expect(bottoms(rows)).toEqual([
		[101, 121],
		[121, 139],
	]);
});

test("rects on the same row share one fit", () => {
	const rows = stackSelectionRows(
		[
			{ top: 102, height: 16 },
			{ top: 102, height: 16 },
		],
		20,
	);
	expect(bottoms(rows)).toEqual([
		[100, 120],
		[100, 120],
	]);
});
