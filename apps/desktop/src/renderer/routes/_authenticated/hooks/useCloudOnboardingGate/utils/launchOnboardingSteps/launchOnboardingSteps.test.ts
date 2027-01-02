import { describe, expect, test } from "bun:test";
import { launchOnboardingSteps } from "./launchOnboardingSteps";

describe("launchOnboardingSteps", () => {
	test("waits while the steps load", () => {
		expect(
			launchOnboardingSteps({ kind: "loading" }, { accountsFailed: false }),
		).toBe("wait");
	});

	test("opens every step, also the ones already done", () => {
		expect(
			launchOnboardingSteps(
				{ kind: "steps", steps: ["account"] },
				{ accountsFailed: false },
			),
		).toEqual(["github", "account"]);
	});

	test("workspace sign-in only needs GitHub, even when account lookup fails", () => {
		const options = { accountsFailed: true, workspaceSignIn: true };
		expect(
			launchOnboardingSteps({ kind: "steps", steps: ["github"] }, options),
		).toEqual(["github"]);
		expect(launchOnboardingSteps({ kind: "nothing-left" }, options)).toBe(
			"none",
		);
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

	test("opens every step when the person asked and the agent accounts did not load", () => {
		expect(
			launchOnboardingSteps(
				{ kind: "nothing-left" },
				{ accountsFailed: true, userAsked: true },
			),
		).toEqual(["github", "account"]);
	});
});
