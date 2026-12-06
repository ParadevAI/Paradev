import { describe, expect, it } from "bun:test";
import { usageRange } from "../usageRange";
import { selectedPeriod } from "./selectedPeriod";

const periods = [{ id: "2026-11-01" }, { id: "2026-10-01" }];

describe("selectedPeriod", () => {
	it("is the chosen period, else the newest", () => {
		expect(selectedPeriod(periods, "2026-10-01")).toBe(periods[1]);
		expect(selectedPeriod(periods, undefined)).toBe(periods[0]);
		expect(selectedPeriod(periods, "2025-01-01")).toBe(periods[0]);
		expect(selectedPeriod(undefined, undefined)).toBeUndefined();
	});
});

describe("a custom range", () => {
	it("is its own Pacific days, not the period around it", () => {
		const resetMidDay = [
			{
				id: "2026-10-27",
				start: new Date("2026-10-27T03:12:00Z"),
				end: new Date("2026-11-27T03:12:00Z"),
			},
		];
		const range = selectedPeriod(resetMidDay, "2026-11-20..2026-11-26");
		expect(range).toEqual({
			kind: "range",
			id: "2026-11-20..2026-11-26",
			start: new Date("2026-11-20T08:00:00Z"),
			end: new Date("2026-11-27T08:00:00Z"),
		});
		expect(usageRange(range)).toEqual({
			from: "2026-11-20T08:00:00.000Z",
			to: "2026-11-27T08:00:00.000Z",
		});
	});

	it("is ignored when its days are not real or out of order", () => {
		expect(selectedPeriod(periods, "2026-11-05..2026-10-20")).toBe(periods[0]);
		expect(selectedPeriod(periods, "2026-02-30..2026-03-02")).toBe(periods[0]);
	});
});
