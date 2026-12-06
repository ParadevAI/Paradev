import { describe, expect, test } from "bun:test";
import { BOX_GB_MINUTES_FEATURE_ID } from "@superset/shared/billing";
import { autoTopupOff } from "./auto-topup-off";

describe("autoTopupOff", () => {
	test("keeps a stored threshold and amount outside today's purchase range", () => {
		expect(
			autoTopupOff([
				{
					featureId: BOX_GB_MINUTES_FEATURE_ID,
					enabled: true,
					threshold: 0,
					quantity: 60,
				},
			]),
		).toEqual({
			featureId: BOX_GB_MINUTES_FEATURE_ID,
			enabled: false,
			threshold: 0,
			quantity: 60,
		});
	});

	test("writes nothing when nothing is stored or it is already off", () => {
		expect(autoTopupOff(undefined)).toBeNull();
		expect(
			autoTopupOff([
				{
					featureId: BOX_GB_MINUTES_FEATURE_ID,
					enabled: false,
					threshold: 6000,
					quantity: 60_000,
				},
			]),
		).toBeNull();
	});
});
