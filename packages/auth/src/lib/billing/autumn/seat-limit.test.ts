import { describe, expect, test } from "bun:test";
import { isAPIError } from "better-auth/api";
import {
	assertSeatAvailable,
	planSeatRefusal,
	SEAT_LIMIT_REACHED,
	seatLimitRefusal,
} from "./seat-limit";

const caps = (
	seatLimit: number | null,
	scheduledSeatLimit: number | null = null,
) => ({
	seatLimit,
	scheduledSeatLimit,
});

describe("seatLimitRefusal", () => {
	test("a plan without a cap admits anyone", () => {
		expect(seatLimitRefusal(caps(null), 500)).toBeNull();
	});

	test("allows the last seat and refuses the one after", () => {
		expect(seatLimitRefusal(caps(5), 4)).toBeNull();
		expect(seatLimitRefusal(caps(5), 5)?.message).toContain("up to 5 members");
	});

	test("a scheduled switch to a lower cap holds the organization to it", () => {
		expect(seatLimitRefusal(caps(null, 5), 4)).toBeNull();
		expect(seatLimitRefusal(caps(null, 5), 5)?.message).toContain(
			"switching to a plan",
		);
		expect(seatLimitRefusal(caps(20, 5), 5)?.message).toContain(
			"switching to a plan",
		);
	});

	test("a scheduled switch to a higher cap leaves the current cap in force", () => {
		expect(seatLimitRefusal(caps(5, 10), 5)?.message).toContain(
			"Upgrade to Team",
		);
	});
});

test("a refusal carries a code and the catalog key clients translate", () => {
	try {
		assertSeatAvailable(caps(5), 5);
		throw new Error("expected a refusal");
	} catch (error) {
		if (!isAPIError(error)) throw error;
		expect(error.body?.code).toBe(SEAT_LIMIT_REACHED);
		expect(error.body?.data).toEqual({
			i18nKey: "serverError.organization.seatLimitReached",
			i18nParams: { limit: 5 },
		});
	}
});

describe("planSeatRefusal", () => {
	test("allows an organization exactly at the cap", () => {
		expect(planSeatRefusal(5, 5)).toBeNull();
	});

	test("refuses an organization above the cap", () => {
		expect(planSeatRefusal(5, 6)?.message).toContain("has 6");
	});

	test("allows any size onto a plan without a cap", () => {
		expect(planSeatRefusal(null, 50)).toBeNull();
	});
});
