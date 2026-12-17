import { describe, expect, test } from "bun:test";
import { useCloudOnboardingStore } from "./cloudOnboardingStore";

describe("cloudOnboardingStore", () => {
	test("hands the first task to one taker only", () => {
		const { handOffFirstTask, takeFirstTask } =
			useCloudOnboardingStore.getState();
		handOffFirstTask({ agentId: null, showedGitHub: true });

		expect(takeFirstTask()).toEqual({ agentId: null, showedGitHub: true });
		expect(takeFirstTask()).toBeNull();
	});
});
