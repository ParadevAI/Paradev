import { describe, expect, test } from "bun:test";
import {
	moveSidebarLane,
	placeSidebarLaneAbove,
	resolveSidebarLaneOrder,
	type SidebarLaneKey,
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

	test("moves a custom lane past a lane of another organization", () => {
		expect(
			moveSidebarLane(
				["custom:a", "custom:other", "pinned", "workspaces", "sessions"],
				"custom:a",
				"pinned",
			),
		).toEqual(["custom:other", "pinned", "custom:a", "workspaces", "sessions"]);
	});
});

describe("custom lanes", () => {
	const stored: SidebarLaneKey[] = ["pinned", "workspaces", "sessions"];

	test("a stored order keeps its custom lane keys", () => {
		expect(
			sanitizeSidebarLaneOrder(["custom:a", "sessions", "custom:", "custom:a"]),
		).toEqual(["custom:a", "sessions", "pinned", "workspaces"]);
	});

	test("a lane with no stored position shows just above Projects, in the given order", () => {
		expect(resolveSidebarLaneOrder(stored, ["custom:a", "custom:b"])).toEqual([
			"pinned",
			"custom:a",
			"custom:b",
			"workspaces",
			"sessions",
		]);
	});

	test("a stored lane that is not one of the current lanes is not shown", () => {
		expect(
			resolveSidebarLaneOrder(
				["custom:gone", "pinned", "custom:a", "workspaces", "sessions"],
				["custom:a"],
			),
		).toEqual(["pinned", "custom:a", "workspaces", "sessions"]);
	});

	test("a new lane is placed above its target", () => {
		expect(placeSidebarLaneAbove(stored, "custom:a", "sessions")).toEqual([
			"pinned",
			"workspaces",
			"custom:a",
			"sessions",
		]);
	});
});
