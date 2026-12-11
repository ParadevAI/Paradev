import { describe, expect, test } from "bun:test";
import { viaWhenMet } from "./viaWhenMet";

const A = "org-a";
const B = "org-b";

describe("viaWhenMet", () => {
	test("met during onboarding in its organization is via onboarding", () => {
		expect(
			viaWhenMet({
				previous: { organizationId: A, met: false },
				current: { organizationId: A, met: true },
				onboardingIn: A,
				loadingAtStartIn: null,
			}),
		).toBe("onboarding");
	});

	test("onboarding in another organization does not count", () => {
		expect(
			viaWhenMet({
				previous: { organizationId: B, met: false },
				current: { organizationId: B, met: true },
				onboardingIn: A,
				loadingAtStartIn: null,
			}),
		).toBe("product");
	});

	test("met while still loading when onboarding started was met before it", () => {
		expect(
			viaWhenMet({
				previous: { organizationId: A, met: undefined },
				current: { organizationId: A, met: true },
				onboardingIn: A,
				loadingAtStartIn: A,
			}),
		).toBe("product");
	});

	test("a first load that onboarding did not wait on is not a change", () => {
		expect(
			viaWhenMet({
				previous: { organizationId: A, met: undefined },
				current: { organizationId: A, met: true },
				onboardingIn: null,
				loadingAtStartIn: null,
			}),
		).toBeNull();
	});

	test("switching organization is not a change", () => {
		expect(
			viaWhenMet({
				previous: { organizationId: A, met: false },
				current: { organizationId: B, met: true },
				onboardingIn: B,
				loadingAtStartIn: B,
			}),
		).toBeNull();
	});

	test("nothing is sent while not met or already met", () => {
		expect(
			viaWhenMet({
				previous: { organizationId: A, met: false },
				current: { organizationId: A, met: false },
				onboardingIn: A,
				loadingAtStartIn: null,
			}),
		).toBeNull();
		expect(
			viaWhenMet({
				previous: { organizationId: A, met: true },
				current: { organizationId: A, met: true },
				onboardingIn: A,
				loadingAtStartIn: A,
			}),
		).toBeNull();
	});
});
