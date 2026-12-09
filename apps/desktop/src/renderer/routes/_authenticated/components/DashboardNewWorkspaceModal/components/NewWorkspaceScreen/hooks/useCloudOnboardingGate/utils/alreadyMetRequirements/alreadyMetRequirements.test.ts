import { describe, expect, test } from "bun:test";
import { alreadyMetRequirements } from "./alreadyMetRequirements";

describe("alreadyMetRequirements", () => {
	test("lists every requirement already true when onboarding starts", () => {
		expect(
			alreadyMetRequirements({
				appInstalled: true,
				hasAgentAccount: true,
				hasEnvironment: true,
			}),
		).toEqual(["github", "environment", "agent"]);
	});

	test("an environment list that has not loaded counts as not met", () => {
		expect(
			alreadyMetRequirements({
				appInstalled: false,
				hasAgentAccount: true,
				hasEnvironment: undefined,
			}),
		).toEqual(["agent"]);
	});
});
