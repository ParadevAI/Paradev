import { describe, expect, test } from "bun:test";
import {
	createRequirementsSyncState,
	handleRequirementsAnswer,
} from "./handleRequirementsAnswer";

const NEEDS_SETUP = {
	github: false,
	environment: false,
	agent: false,
	eligible: true,
};
const NOT_ELIGIBLE = {
	github: null,
	environment: null,
	agent: null,
	eligible: false,
};
const CHOICE = { dismissed: false, reachedFirstTask: false };

describe("handleRequirementsAnswer", () => {
	test("opens on the first answer, once", () => {
		const state = createRequirementsSyncState();
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 1,
				...CHOICE,
			}),
		).toEqual({ trigger: "launch", claimKey: "cloud-onboarding-launch" });
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 2,
				...CHOICE,
			}),
		).toBeNull();
	});

	test("ignores an answer from before an organization switch", () => {
		const state = createRequirementsSyncState();
		state.handledUpTo = 10;
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-2",
				requirements: NEEDS_SETUP,
				answeredAt: 9,
				...CHOICE,
			}),
		).toBeNull();
		expect(state.launchChecked).toBe(false);
		expect(state.lastAnswer).toBeNull();
	});

	test("does not use up the start-up check on an answer with unknown eligibility", () => {
		const state = createRequirementsSyncState();
		handleRequirementsAnswer(state, {
			userId: "user-1",
			organizationId: "org-1",
			requirements: { ...NEEDS_SETUP, eligible: null },
			answeredAt: 1,
			...CHOICE,
		});
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 2,
				...CHOICE,
			})?.trigger,
		).toBe("launch");
	});

	test("opens after an upgrade in that organization, with a key per organization", () => {
		const state = createRequirementsSyncState();
		handleRequirementsAnswer(state, {
			userId: "user-1",
			organizationId: "org-1",
			requirements: NOT_ELIGIBLE,
			answeredAt: 1,
			...CHOICE,
		});
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 2,
				...CHOICE,
				reachedFirstTask: true,
			}),
		).toEqual({
			trigger: "upgrade",
			claimKey: "cloud-onboarding-upgrade:org-1",
		});
	});

	test("does not take an eligible answer in a newly switched-to organization as an upgrade", () => {
		const state = createRequirementsSyncState();
		handleRequirementsAnswer(state, {
			userId: "user-1",
			organizationId: "org-1",
			requirements: NOT_ELIGIBLE,
			answeredAt: 1,
			...CHOICE,
		});
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-2",
				requirements: NEEDS_SETUP,
				answeredAt: 2,
				...CHOICE,
			}),
		).toBeNull();
	});

	test("does not use an organization's answer from before a switch as an upgrade baseline", () => {
		const state = createRequirementsSyncState();
		for (const [answeredAt, organizationId, requirements] of [
			[1, "org-1", NOT_ELIGIBLE],
			[2, "org-2", NOT_ELIGIBLE],
		] as const) {
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId,
				requirements,
				answeredAt,
				...CHOICE,
			});
		}
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 3,
				...CHOICE,
			}),
		).toBeNull();
	});

	test("drops the baseline on an unknown answer from another organization", () => {
		const state = createRequirementsSyncState();
		for (const [answeredAt, organizationId, requirements] of [
			[1, "org-1", NOT_ELIGIBLE],
			[2, "org-2", { ...NEEDS_SETUP, eligible: null }],
		] as const) {
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId,
				requirements,
				answeredAt,
				...CHOICE,
			});
		}
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 3,
				...CHOICE,
			}),
		).toBeNull();
	});

	test("does not use another person's answer as an upgrade baseline", () => {
		const state = createRequirementsSyncState();
		handleRequirementsAnswer(state, {
			userId: "user-1",
			organizationId: "org-1",
			requirements: NOT_ELIGIBLE,
			answeredAt: 1,
			...CHOICE,
		});
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-2",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 2,
				...CHOICE,
			}),
		).toBeNull();
	});

	test("does not open on start for someone who already went to the first task", () => {
		const state = createRequirementsSyncState();
		expect(
			handleRequirementsAnswer(state, {
				userId: "user-1",
				organizationId: "org-1",
				requirements: NEEDS_SETUP,
				answeredAt: 1,
				...CHOICE,
				reachedFirstTask: true,
			}),
		).toBeNull();
	});
});
