import { describe, expect, test } from "bun:test";
import { useCloudOnboardingStore } from "./cloudOnboardingStore";

describe("cloudOnboardingStore", () => {
	test("keeps the first task until it is cleared", () => {
		const firstTask = {
			userId: "user-1",
			organizationId: "org-1",
			showedGitHub: true,
		};
		useCloudOnboardingStore.getState().handOffFirstTask(firstTask);
		expect(useCloudOnboardingStore.getState().firstTask).toEqual(firstTask);
		expect(useCloudOnboardingStore.getState().firstTask).toEqual(firstTask);

		useCloudOnboardingStore.getState().clearFirstTask();
		expect(useCloudOnboardingStore.getState().firstTask).toBeNull();
	});
});
