import { describe, expect, test } from "bun:test";
import { howMet, onboardingHow } from "./onboarding-how";

const JOINED = new Date("2026-11-10T00:00:00Z");

describe("howMet", () => {
	test("the person did it themselves", () => {
		expect(
			howMet({
				userId: "user-1",
				doneBy: "user-1",
				doneAt: new Date("2026-11-01T00:00:00Z"),
				joinedAt: JOINED,
			}),
		).toBe("self");
	});

	test("it was already done when they joined", () => {
		expect(
			howMet({
				userId: "user-1",
				doneBy: "user-2",
				doneAt: new Date("2026-11-01T00:00:00Z"),
				joinedAt: JOINED,
			}),
		).toBe("existing");
	});

	test("a teammate did it after they joined", () => {
		expect(
			howMet({
				userId: "user-1",
				doneBy: null,
				doneAt: new Date("2026-11-20T00:00:00Z"),
				joinedAt: JOINED,
			}),
		).toBe("teammate");
	});
});

describe("onboardingHow", () => {
	test("an agent credential is always the person's own", async () => {
		expect(await onboardingHow("user-1", "org-1", "agent")).toBe("self");
	});

	test("a step that is not a string has no answer", async () => {
		expect(await onboardingHow("user-1", "org-1", 3)).toBeNull();
	});
});
