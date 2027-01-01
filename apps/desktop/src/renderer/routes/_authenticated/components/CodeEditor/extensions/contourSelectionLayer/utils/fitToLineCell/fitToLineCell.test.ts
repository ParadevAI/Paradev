import { expect, test } from "bun:test";
import { fitToLineCell } from "./fitToLineCell";

test("a rect shorter than a line grows to the line cell, centered", () => {
	expect(fitToLineCell({ top: 102, height: 16 }, 20)).toEqual({
		top: 100,
		height: 20,
	});
});

test("a rect that spans several wrapped rows keeps its full height", () => {
	expect(fitToLineCell({ top: 120, height: 60 }, 20)).toEqual({
		top: 120,
		height: 60,
	});
});
