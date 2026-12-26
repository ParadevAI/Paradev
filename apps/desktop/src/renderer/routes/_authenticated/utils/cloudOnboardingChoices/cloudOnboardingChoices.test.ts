import { beforeEach, describe, expect, test } from "bun:test";
import {
	cloudOnboardingChoice,
	dismissCloudOnboarding,
	markFirstCloudTaskReached,
} from "./cloudOnboardingChoices";

const KEY = "cloud-onboarding-choices-v1";

beforeEach(() => localStorage.clear());

describe("cloudOnboardingChoices", () => {
	test("keeps each person's choice apart", () => {
		dismissCloudOnboarding("user-a");
		markFirstCloudTaskReached("user-b");

		expect(cloudOnboardingChoice("user-a")).toEqual({ dismissed: true });
		expect(cloudOnboardingChoice("user-b")).toEqual({
			reachedFirstTask: true,
		});
		expect(cloudOnboardingChoice("user-c")).toEqual({});
	});

	test("keeps both choices of one person", () => {
		markFirstCloudTaskReached("user-a");
		dismissCloudOnboarding("user-a");

		expect(cloudOnboardingChoice("user-a")).toEqual({
			dismissed: true,
			reachedFirstTask: true,
		});
	});

	test("records nothing without a signed-in person", () => {
		dismissCloudOnboarding(null);
		expect(localStorage.getItem(KEY)).toBeNull();
		expect(cloudOnboardingChoice(null)).toEqual({});
	});

	test("keeps only the 20 people who chose last", () => {
		for (let index = 0; index < 25; index += 1) {
			dismissCloudOnboarding(`user-${index}`);
		}
		markFirstCloudTaskReached("user-5");

		const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}");
		expect(Object.keys(stored)).toHaveLength(20);
		expect(cloudOnboardingChoice("user-0")).toEqual({});
		expect(cloudOnboardingChoice("user-24")).toEqual({ dismissed: true });
		expect(cloudOnboardingChoice("user-5")).toEqual({
			dismissed: true,
			reachedFirstTask: true,
		});
	});

	test("reads a broken value as no choice", () => {
		localStorage.setItem(KEY, "not json");
		expect(cloudOnboardingChoice("user-a")).toEqual({});
		localStorage.setItem(KEY, "[1]");
		expect(cloudOnboardingChoice("user-a")).toEqual({});
	});
});
