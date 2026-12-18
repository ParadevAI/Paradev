import { describe, expect, test } from "bun:test";
import { laneDropPosition } from "./laneDropPosition";

const lanes = [
	{ lane: "pinned" as const, top: 100, bottom: 200 },
	{ lane: "workspaces" as const, top: 212, bottom: 612 },
	{ lane: "sessions" as const, top: 624, bottom: 700 },
];

describe("laneDropPosition", () => {
	test("the top half of the lane under the pointer is before it", () => {
		expect(
			laneDropPosition({ pointerY: 120, lanes, dragged: "sessions" }),
		).toEqual({ lane: "pinned", side: "before" });
	});

	test("the bottom half of the lane under the pointer is after it", () => {
		expect(
			laneDropPosition({ pointerY: 690, lanes, dragged: "pinned" }),
		).toEqual({ lane: "sessions", side: "after" });
		expect(
			laneDropPosition({ pointerY: 412, lanes, dragged: "pinned" }),
		).toEqual({ lane: "workspaces", side: "after" });
	});

	test("a pointer over no lane uses the closest lane", () => {
		expect(
			laneDropPosition({ pointerY: 20, lanes, dragged: "sessions" }),
		).toEqual({ lane: "pinned", side: "before" });
		expect(
			laneDropPosition({ pointerY: 900, lanes, dragged: "pinned" }),
		).toEqual({ lane: "sessions", side: "after" });
		expect(
			laneDropPosition({ pointerY: 203, lanes, dragged: "sessions" }),
		).toEqual({ lane: "pinned", side: "after" });
	});

	test("a pointer over the dragged lane changes nothing", () => {
		expect(
			laneDropPosition({ pointerY: 300, lanes, dragged: "workspaces" }),
		).toBeNull();
		expect(
			laneDropPosition({ pointerY: 608, lanes, dragged: "workspaces" }),
		).toBeNull();
	});

	test("the near side of a neighbour is the dragged lane's own place", () => {
		expect(
			laneDropPosition({ pointerY: 190, lanes, dragged: "workspaces" }),
		).toBeNull();
		expect(
			laneDropPosition({ pointerY: 630, lanes, dragged: "workspaces" }),
		).toBeNull();
	});

	test("the far side of a neighbour moves the lane past it", () => {
		expect(
			laneDropPosition({ pointerY: 149, lanes, dragged: "workspaces" }),
		).toEqual({ lane: "pinned", side: "before" });
		expect(
			laneDropPosition({ pointerY: 663, lanes, dragged: "workspaces" }),
		).toEqual({ lane: "sessions", side: "after" });
	});

	test("reads the lanes in screen order, not in list order", () => {
		expect(
			laneDropPosition({
				pointerY: 630,
				lanes: [lanes[2], lanes[0], lanes[1]],
				dragged: "pinned",
			}),
		).toEqual({ lane: "sessions", side: "before" });
	});

	test("is null when the dragged lane is not measured", () => {
		expect(
			laneDropPosition({
				pointerY: 120,
				lanes: lanes.slice(1),
				dragged: "pinned",
			}),
		).toBeNull();
	});
});
