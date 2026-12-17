import { describe, expect, test } from "bun:test";
import { shouldOpenOnLaunch } from "./shouldOpenOnLaunch";

const NONE_MET = { github: false, environment: false, agent: false };
const ALL_MET = { github: true, environment: true, agent: true };

describe("shouldOpenOnLaunch", () => {
	test("opens for an eligible person with a step to do", () => {
		expect(
			shouldOpenOnLaunch({ ...NONE_MET, eligible: true }, { dismissed: false }),
		).toBe(true);
		expect(
			shouldOpenOnLaunch(
				{ ...ALL_MET, environment: false, eligible: true },
				{ dismissed: false },
			),
		).toBe(true);
	});

	test("stays closed when every step is met", () => {
		expect(
			shouldOpenOnLaunch({ ...ALL_MET, eligible: true }, { dismissed: false }),
		).toBe(false);
	});

	test("stays closed when not eligible, or when an older API leaves the field out", () => {
		expect(
			shouldOpenOnLaunch(
				{ ...NONE_MET, eligible: false },
				{ dismissed: false },
			),
		).toBe(false);
		expect(shouldOpenOnLaunch(NONE_MET, { dismissed: false })).toBe(false);
		expect(shouldOpenOnLaunch(null, { dismissed: false })).toBe(false);
	});

	test("stays closed after don't show again", () => {
		expect(
			shouldOpenOnLaunch({ ...NONE_MET, eligible: true }, { dismissed: true }),
		).toBe(false);
	});
});
