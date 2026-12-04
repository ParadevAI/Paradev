import { describe, expect, mock, test } from "bun:test";
import { applyCloudOnboardingDecision } from "./applyCloudOnboardingDecision";

function actions() {
	return { markOnboarded: mock(), openOnboarding: mock() };
}

describe("applyCloudOnboardingDecision", () => {
	test("with nothing left to set up, records onboarding as done and sends without the modal", () => {
		const spies = actions();
		expect(applyCloudOnboardingDecision({ kind: "nothing-left" }, spies)).toBe(
			"send",
		);
		expect(spies.markOnboarded).toHaveBeenCalledTimes(1);
		expect(spies.openOnboarding).not.toHaveBeenCalled();
	});

	test("opens the modal with the missing steps and holds the send", () => {
		const spies = actions();
		expect(
			applyCloudOnboardingDecision(
				{ kind: "steps", steps: ["environment", "account"] },
				spies,
			),
		).toBe("stop");
		expect(spies.openOnboarding).toHaveBeenCalledWith([
			"environment",
			"account",
		]);
		expect(spies.markOnboarded).not.toHaveBeenCalled();
	});

	test("an onboarded person sends straight away, and a pending check waits", () => {
		const spies = actions();
		expect(applyCloudOnboardingDecision({ kind: "onboarded" }, spies)).toBe(
			"send",
		);
		expect(applyCloudOnboardingDecision({ kind: "loading" }, spies)).toBe(
			"wait",
		);
		expect(spies.markOnboarded).not.toHaveBeenCalled();
		expect(spies.openOnboarding).not.toHaveBeenCalled();
	});
});
