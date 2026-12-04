import { describe, expect, test } from "bun:test";
import { pickCloudOnboardingSteps } from "./pickCloudOnboardingSteps";

const CONNECTED = {
	appInstalled: true,
	accountConnected: true,
	accountAvailable: true,
};
const READY = {
	onboarded: false,
	github: CONNECTED,
	hasStartableEnvironment: true,
	hasAgentAccount: true,
};

describe("pickCloudOnboardingSteps", () => {
	test("a person who finished onboarding is not asked again", () => {
		expect(
			pickCloudOnboardingSteps({
				onboarded: true,
				github: undefined,
				hasStartableEnvironment: undefined,
				hasAgentAccount: undefined,
			}),
		).toEqual({ kind: "onboarded" });
	});

	test("waits while any check is still loading", () => {
		expect(
			pickCloudOnboardingSteps({ ...READY, hasAgentAccount: undefined }),
		).toEqual({ kind: "loading" });
		expect(
			pickCloudOnboardingSteps({ ...READY, onboarded: undefined }),
		).toEqual({ kind: "loading" });
	});

	test("a person who already has everything skips the modal", () => {
		expect(pickCloudOnboardingSteps(READY)).toEqual({ kind: "nothing-left" });
	});

	test("a new person gets every step, in order", () => {
		expect(
			pickCloudOnboardingSteps({
				onboarded: false,
				github: {
					appInstalled: false,
					accountConnected: false,
					accountAvailable: true,
				},
				hasStartableEnvironment: false,
				hasAgentAccount: false,
			}),
		).toEqual({ kind: "steps", steps: ["github", "environment", "account"] });
	});

	test("a teammate in a set-up organization only adds accounts", () => {
		expect(
			pickCloudOnboardingSteps({ ...READY, hasAgentAccount: false }),
		).toEqual({ kind: "steps", steps: ["account"] });
	});

	test("asks for the personal account only where it can be connected", () => {
		const withoutAccount = { ...CONNECTED, accountConnected: false };
		expect(
			pickCloudOnboardingSteps({ ...READY, github: withoutAccount }),
		).toEqual({ kind: "steps", steps: ["github"] });
		expect(
			pickCloudOnboardingSteps({
				...READY,
				github: { ...withoutAccount, accountAvailable: false },
			}),
		).toEqual({ kind: "nothing-left" });
	});
});
