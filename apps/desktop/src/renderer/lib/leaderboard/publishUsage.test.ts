import { describe, expect, test } from "bun:test";
import { MAX_BACKFILL_DAYS } from "@superset/trpc/leaderboard-periods";
import { launchBackfillDays } from "./publishUsage";

describe("launchBackfillDays", () => {
	test("reaches launch day", () => {
		expect(launchBackfillDays(new Date("2026-09-18T12:00:00.000Z"))).toBe(52);
	});

	test("stops at the host's ceiling once launch is older", () => {
		expect(launchBackfillDays(new Date("2027-09-18T12:00:00.000Z"))).toBe(
			MAX_BACKFILL_DAYS,
		);
	});

	test("never asks the host for a window it would reject", () => {
		for (const day of [
			"2026-07-29",
			"2026-10-26",
			"2026-10-27",
			"2027-01-01",
			"2030-01-01",
		]) {
			expect(
				launchBackfillDays(new Date(`${day}T12:00:00.000Z`)),
			).toBeLessThanOrEqual(MAX_BACKFILL_DAYS);
		}
	});
});
