import { describe, expect, test } from "bun:test";
import {
	moveSidebarLane,
	sanitizeSidebarLaneOrder,
} from "./sidebar-lane-order";

describe("sanitizeSidebarLaneOrder", () => {
	test("keeps a stored order", () => {
		expect(
			sanitizeSidebarLaneOrder(["sessions", "pinned", "workspaces"]),
		).toEqual(["sessions", "pinned", "workspaces"]);
	});

	test("drops unknown and repeated lanes and appends the missing ones", () => {
		expect(
			sanitizeSidebarLaneOrder(["sessions", "cloud", "sessions", 4]),
		).toEqual(["sessions", "pinned", "workspaces"]);
	});

	test("falls back to the default order for a value that is not a list", () => {
		expect(sanitizeSidebarLaneOrder(undefined)).toEqual([
			"pinned",
			"workspaces",
			"sessions",
		]);
	});
});

describe("moveSidebarLane", () => {
	const order = ["pinned", "workspaces", "sessions"] as const;

	test("puts the lane before the target", () => {
		expect(moveSidebarLane([...order], "sessions", "pinned", "before")).toEqual(
			["sessions", "pinned", "workspaces"],
		);
		expect(moveSidebarLane([...order], "pinned", "sessions", "before")).toEqual(
			["workspaces", "pinned", "sessions"],
		);
	});

	test("puts the lane after the target", () => {
		expect(moveSidebarLane([...order], "pinned", "sessions", "after")).toEqual([
			"workspaces",
			"sessions",
			"pinned",
		]);
		expect(moveSidebarLane([...order], "sessions", "pinned", "after")).toEqual([
			"pinned",
			"sessions",
			"workspaces",
		]);
	});

	test("lands next to the target when a lane between them is not shown", () => {
		expect(
			moveSidebarLane(
				["workspaces", "pinned", "sessions"],
				"sessions",
				"workspaces",
				"before",
			),
		).toEqual(["sessions", "workspaces", "pinned"]);
	});

	test("returns the same order when nothing moves", () => {
		expect(moveSidebarLane([...order], "pinned", "pinned", "after")).toEqual([
			...order,
		]);
	});
});
