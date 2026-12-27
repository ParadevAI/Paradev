import { expect, test } from "bun:test";
import { framePressPoint } from "./frame-press";

test("a subframe press maps to the window at the current zoom on another display", () => {
	const point = framePressPoint(
		{ globalX: -1125, globalY: 300 },
		{ x: -1500, y: 50 },
		1.25,
	);
	expect(point).toEqual({ x: 300, y: 200 });
});

test("missing screen coordinates cannot activate a pane", () => {
	expect(framePressPoint({}, { x: 0, y: 0 }, 1)).toBeNull();
});
