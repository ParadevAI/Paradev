import { describe, expect, test } from "bun:test";
import { useCloudOnboardingStore } from "./cloudOnboardingStore";

describe("cloudOnboardingStore", () => {
	test("keeps the first task until that same task is cleared", () => {
		const firstTask = {
			userId: "user-1",
			organizationId: "org-1",
			showedGitHub: true,
		};
		const { handOffFirstTask, clearFirstTask } =
			useCloudOnboardingStore.getState();
		handOffFirstTask(firstTask);
		clearFirstTask({ ...firstTask });
		expect(useCloudOnboardingStore.getState().firstTask).toBe(firstTask);

		clearFirstTask(firstTask);
		expect(useCloudOnboardingStore.getState().firstTask).toBeNull();
	});
});
