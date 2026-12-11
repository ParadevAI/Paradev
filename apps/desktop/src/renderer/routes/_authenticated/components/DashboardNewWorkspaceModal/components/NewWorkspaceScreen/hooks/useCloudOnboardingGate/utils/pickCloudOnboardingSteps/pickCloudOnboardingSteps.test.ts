import { describe, expect, test } from "bun:test";
import {
	type CloudOnboardingDecision,
	pickCloudOnboardingSteps,
} from "./pickCloudOnboardingSteps";

const READY = {
	onboarded: false,
	githubAppInstalled: true,
	accountsFailed: false,
	isAgentReady: true,
};

describe("pickCloudOnboardingSteps", () => {
	test("a person who finished onboarding is not asked again", () => {
		expect(
			pickCloudOnboardingSteps({
				onboarded: true,
				githubAppInstalled: undefined,
				accountsFailed: false,
				isAgentReady: true,
			}),
		).toEqual({ kind: "onboarded" });
	});

	test("asks for the picked agent's account, also after onboarding", () => {
		const step: CloudOnboardingDecision = { kind: "steps", steps: ["account"] };
		expect(pickCloudOnboardingSteps({ ...READY, isAgentReady: false })).toEqual(
			step,
		);
		expect(
			pickCloudOnboardingSteps({
				...READY,
				onboarded: true,
				isAgentReady: false,
			}),
		).toEqual(step);
	});

	test("waits while any check is still loading", () => {
		expect(
			pickCloudOnboardingSteps({ ...READY, isAgentReady: undefined }),
		).toEqual({ kind: "loading" });
		expect(
			pickCloudOnboardingSteps({ ...READY, onboarded: undefined }),
		).toEqual({ kind: "loading" });
		expect(
			pickCloudOnboardingSteps({ ...READY, githubAppInstalled: undefined }),
		).toEqual({ kind: "loading" });
	});

	test("a person whose picked agent is ready skips the modal", () => {
		expect(pickCloudOnboardingSteps(READY)).toEqual({ kind: "nothing-left" });
	});

	test("a new person gets every step, in order", () => {
		expect(
			pickCloudOnboardingSteps({
				...READY,
				githubAppInstalled: false,
				isAgentReady: false,
			}),
		).toEqual({ kind: "steps", steps: ["github", "account"] });
	});

	test("a teammate in a set-up organization only adds the picked agent", () => {
		expect(pickCloudOnboardingSteps({ ...READY, isAgentReady: false })).toEqual(
			{ kind: "steps", steps: ["account"] },
		);
	});

	test("a built-in agent such as pdev needs no account step", () => {
		expect(
			pickCloudOnboardingSteps({ ...READY, githubAppInstalled: false }),
		).toEqual({ kind: "steps", steps: ["github"] });
	});

	test("a failed account load shows the account step with the error", () => {
		expect(
			pickCloudOnboardingSteps({
				...READY,
				accountsFailed: true,
				isAgentReady: undefined,
			}),
		).toEqual({ kind: "steps", steps: ["account"] });
	});
});
