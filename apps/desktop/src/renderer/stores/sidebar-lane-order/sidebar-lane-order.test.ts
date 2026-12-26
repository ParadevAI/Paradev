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
	test("puts the lane at the target's position in either direction", () => {
		expect(
			moveSidebarLane(
				["pinned", "workspaces", "sessions"],
				"sessions",
				"pinned",
			),
		).toEqual(["sessions", "pinned", "workspaces"]);
		expect(
			moveSidebarLane(
				["pinned", "workspaces", "sessions"],
				"pinned",
				"sessions",
			),
		).toEqual(["workspaces", "sessions", "pinned"]);
	});

	test("lands next to the target when a lane between them is not shown", () => {
		expect(
			moveSidebarLane(
				["workspaces", "pinned", "sessions"],
				"sessions",
				"workspaces",
			),
		).toEqual(["sessions", "workspaces", "pinned"]);
	});

	test("returns the same order when nothing moves", () => {
		const order = ["pinned", "workspaces", "sessions"] as const;
		expect(moveSidebarLane([...order], "pinned", "pinned")).toEqual([...order]);
	});
});
