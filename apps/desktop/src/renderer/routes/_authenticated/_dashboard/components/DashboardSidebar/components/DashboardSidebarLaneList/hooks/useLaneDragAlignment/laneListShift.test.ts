import { describe, expect, test } from "bun:test";
import { laneListShift } from "./laneListShift";

const view = { viewTop: 100, viewBottom: 900 };

describe("laneListShift", () => {
	test("moves the folded slot back to where the lane was picked up", () => {
		expect(
			laneListShift({
				...view,
				pickupTop: 640,
				slotTop: 188,
				listTop: 100,
				listBottom: 250,
			}),
		).toBe(452);
	});

	test("is zero when the fold did not move the lane", () => {
		expect(
			laneListShift({
				...view,
				pickupTop: 100,
				slotTop: 100,
				listTop: 100,
				listBottom: 250,
			}),
		).toBe(0);
	});

	test("keeps the last lane above the bottom of the view", () => {
		expect(
			laneListShift({
				...view,
				pickupTop: 860,
				slotTop: 108,
				listTop: 100,
				listBottom: 250,
			}),
		).toBe(650);
	});

	test("keeps the first lane below the top of the view", () => {
		expect(
			laneListShift({
				...view,
				pickupTop: 120,
				slotTop: 188,
				listTop: 100,
				listBottom: 250,
			}),
		).toBe(0);
	});

	test("a list taller than the view fills it and does not follow the scroll position", () => {
		expect(
			laneListShift({
				...view,
				pickupTop: 500,
				slotTop: 860,
				listTop: -1200,
				listBottom: 900,
			}),
		).toBe(0);
	});
});
