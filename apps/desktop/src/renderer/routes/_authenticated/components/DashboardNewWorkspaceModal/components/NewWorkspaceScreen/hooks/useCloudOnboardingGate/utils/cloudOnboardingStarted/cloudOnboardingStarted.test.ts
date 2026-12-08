import { describe, expect, test } from "bun:test";
import { cloudOnboardingStarted } from "./cloudOnboardingStarted";

describe("cloudOnboardingStarted", () => {
	test("a first cloud send starts onboarding with the steps still to do", () => {
		expect(
			cloudOnboardingStarted(false, {
				kind: "steps",
				steps: ["github", "account"],
			}),
		).toEqual({ steps: ["github", "account"] });
	});

	test("a first cloud send with everything set up starts it with no steps", () => {
		expect(cloudOnboardingStarted(false, { kind: "nothing-left" })).toEqual({
			steps: [],
		});
	});

	test("an onboarded person who must set up another agent does not start it", () => {
		expect(
			cloudOnboardingStarted(true, { kind: "steps", steps: ["account"] }),
		).toBeNull();
	});

	test("nothing starts while the checks load", () => {
		expect(cloudOnboardingStarted(false, { kind: "loading" })).toBeNull();
		expect(cloudOnboardingStarted(undefined, { kind: "loading" })).toBeNull();
	});
});
