import { describe, expect, test } from "bun:test";
import { launchOnboardingSteps } from "./launchOnboardingSteps";

describe("launchOnboardingSteps", () => {
	test("waits while the steps load", () => {
		expect(
			launchOnboardingSteps({ kind: "loading" }, { accountsFailed: false }),
		).toBe("wait");
	});

	test("opens the steps that are left", () => {
		expect(
			launchOnboardingSteps(
				{ kind: "steps", steps: ["github", "account"] },
				{ accountsFailed: false },
			),
		).toEqual(["github", "account"]);
	});

	test("is none when everything is set up", () => {
		expect(
			launchOnboardingSteps(
				{ kind: "nothing-left" },
				{ accountsFailed: false },
			),
		).toBe("none");
	});

	test("waits when the agent accounts did not load, instead of saying nothing is left", () => {
		expect(
			launchOnboardingSteps(
				{ kind: "steps", steps: ["account"] },
				{ accountsFailed: true },
			),
		).toBe("wait");
		expect(
			launchOnboardingSteps({ kind: "nothing-left" }, { accountsFailed: true }),
		).toBe("wait");
	});
});
