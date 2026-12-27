import { describe, expect, test } from "bun:test";
import { onboardingOpenTrigger } from "./onboardingOpenTrigger";

const NEEDS_SETUP = {
	github: false,
	environment: false,
	agent: false,
	eligible: true,
};

describe("onboardingOpenTrigger", () => {
	test("opens on the first answer after start", () => {
		expect(
			onboardingOpenTrigger({
				requirements: NEEDS_SETUP,
				firstAnswer: true,
				wasEligible: null,
				dismissed: false,
				reachedFirstTask: false,
			}),
		).toBe("launch");
	});

	test("opens when the organization becomes eligible during the session", () => {
		expect(
			onboardingOpenTrigger({
				requirements: NEEDS_SETUP,
				firstAnswer: false,
				wasEligible: false,
				dismissed: false,
				reachedFirstTask: false,
			}),
		).toBe("upgrade");
	});

	test("does not open again for an organization that was already eligible", () => {
		expect(
			onboardingOpenTrigger({
				requirements: NEEDS_SETUP,
				firstAnswer: false,
				wasEligible: true,
				dismissed: false,
				reachedFirstTask: false,
			}),
		).toBe(null);
	});

	test("does not open on a switch to another organization", () => {
		expect(
			onboardingOpenTrigger({
				requirements: NEEDS_SETUP,
				firstAnswer: false,
				wasEligible: null,
				dismissed: false,
				reachedFirstTask: false,
			}),
		).toBe(null);
	});

	test("does not open after an upgrade when dismissed or nothing is left to set up", () => {
		expect(
			onboardingOpenTrigger({
				requirements: NEEDS_SETUP,
				firstAnswer: false,
				wasEligible: false,
				dismissed: true,
				reachedFirstTask: false,
			}),
		).toBe(null);
		expect(
			onboardingOpenTrigger({
				requirements: { ...NEEDS_SETUP, github: true, agent: true },
				firstAnswer: false,
				wasEligible: false,
				dismissed: false,
				reachedFirstTask: false,
			}),
		).toBe(null);
	});

	test("does not open on start after the first task, but still opens after an upgrade", () => {
		expect(
			onboardingOpenTrigger({
				requirements: NEEDS_SETUP,
				firstAnswer: true,
				wasEligible: null,
				dismissed: false,
				reachedFirstTask: true,
			}),
		).toBe(null);
		expect(
			onboardingOpenTrigger({
				requirements: NEEDS_SETUP,
				firstAnswer: false,
				wasEligible: false,
				dismissed: false,
				reachedFirstTask: true,
			}),
		).toBe("upgrade");
	});
});
