import { describe, expect, test } from "bun:test";
import {
	axisDateFormat,
	computePeriodDeltas,
	DAY_MS,
	WEEK_MS,
} from "./starPace";

describe("computePeriodDeltas", () => {
	const points = [
		{ date: "2026-01-05", stars: 100 },
		{ date: "2026-01-12", stars: 170 },
	];

	test("treats the last period as partial when the given clock is inside it", () => {
		const now = Date.UTC(2026, 0, 12) + 2 * DAY_MS;
		const [delta] = computePeriodDeltas(points, WEEK_MS, now);
		expect(delta?.isPartial).toBe(true);
		expect(delta?.perDay).toBe(35);
		expect(delta?.projectedTotal).toBe(245);
	});

	test("treats the last period as complete when the given clock is past it", () => {
		const now = Date.UTC(2026, 1, 1);
		const [delta] = computePeriodDeltas(points, WEEK_MS, now);
		expect(delta?.isPartial).toBe(false);
		expect(delta?.projectedTotal).toBe(70);
	});
});

describe("axisDateFormat", () => {
	test("names days when the range is shorter than a year", () => {
		expect(
			axisDateFormat([{ date: "2026-01-05" }, { date: "2026-01-26" }], "day"),
		).toEqual({ month: "short", day: "numeric" });
	});

	test("names months and years for weeks over a year or more", () => {
		expect(
			axisDateFormat([{ date: "2024-01-01" }, { date: "2026-01-26" }], "week"),
		).toEqual({ month: "short", year: "numeric" });
	});

	test("keeps the day for days over a year or more", () => {
		expect(
			axisDateFormat([{ date: "2024-01-01" }, { date: "2026-01-26" }], "day"),
		).toEqual({ month: "short", day: "numeric", year: "numeric" });
	});
});
