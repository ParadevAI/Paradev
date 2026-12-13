import { describe, expect, test } from "bun:test";
import {
	hasEveryLane,
	placeItemsInLane,
	readCustomLanes,
	type SidebarCustomLane,
	withoutStaleItems,
} from "./customLanes";

const lane = (id: string, itemKeys: string[]): SidebarCustomLane => ({
	id,
	name: id,
	isCollapsed: false,
	itemKeys,
});

describe("readCustomLanes", () => {
	test("a lane stored without item keys takes the projects that point at it, in sidebar order", () => {
		const lanes = readCustomLanes(
			[
				{ id: "work", name: "Work", isCollapsed: true },
				{ id: "empty", name: "Empty", isCollapsed: false },
			],
			[
				{ projectId: "c", groupId: "work", tabOrder: 3 },
				{ projectId: "a", groupId: null, tabOrder: 1 },
				{ projectId: "b", groupId: "work", tabOrder: 2 },
				{ projectId: "d", groupId: "removed", tabOrder: 4 },
			],
		);
		expect(lanes).toEqual([
			{
				id: "work",
				name: "Work",
				isCollapsed: true,
				itemKeys: ["project:b", "project:c"],
			},
			{ id: "empty", name: "Empty", isCollapsed: false, itemKeys: [] },
		]);
	});

	test("stored item keys win over the project rows", () => {
		const lanes = readCustomLanes(
			[
				{
					id: "work",
					name: "Work",
					isCollapsed: false,
					itemKeys: ["workspace:w"],
				},
			],
			[{ projectId: "a", groupId: "work", tabOrder: 1 }],
		);
		expect(lanes[0]?.itemKeys).toEqual(["workspace:w"]);
	});
});

describe("placeItemsInLane", () => {
	const lanes = [lane("a", ["project:1", "workspace:2"]), lane("b", ["x"])];

	test("an item moved to a lane leaves the lane it was in", () => {
		expect(placeItemsInLane(lanes, ["project:1"], "b")).toEqual([
			lane("a", ["workspace:2"]),
			lane("b", ["x", "project:1"]),
		]);
	});

	test("places at the start, before and after a key", () => {
		expect(placeItemsInLane(lanes, ["n"], "a", "start")[0]?.itemKeys).toEqual([
			"n",
			"project:1",
			"workspace:2",
		]);
		expect(
			placeItemsInLane(lanes, ["n"], "a", { before: "workspace:2" })[0]
				?.itemKeys,
		).toEqual(["project:1", "n", "workspace:2"]);
		expect(
			placeItemsInLane(lanes, ["workspace:2"], "a", { before: "project:1" })[0]
				?.itemKeys,
		).toEqual(["workspace:2", "project:1"]);
		expect(
			placeItemsInLane(lanes, ["project:1"], "a", { after: "workspace:2" })[0]
				?.itemKeys,
		).toEqual(["workspace:2", "project:1"]);
	});

	test("a null lane only takes the items out", () => {
		expect(placeItemsInLane(lanes, ["workspace:2", "x"], null)).toEqual([
			lane("a", ["project:1"]),
			lane("b", []),
		]);
	});
});

test("withoutStaleItems drops the keys that no longer exist", () => {
	expect(
		withoutStaleItems([lane("a", ["project:1", "workspace:gone"])], (key) =>
			key.startsWith("project:"),
		),
	).toEqual([lane("a", ["project:1"])]);
});

describe("hasEveryLane", () => {
	test("a lane removed since the ids were read is reported", () => {
		const lanes = [lane("work", []), lane("later", [])];
		expect(hasEveryLane(["work", "later"], lanes)).toBe(true);
		expect(hasEveryLane(["work", "gone"], lanes)).toBe(false);
		expect(hasEveryLane([], [])).toBe(true);
	});
});
