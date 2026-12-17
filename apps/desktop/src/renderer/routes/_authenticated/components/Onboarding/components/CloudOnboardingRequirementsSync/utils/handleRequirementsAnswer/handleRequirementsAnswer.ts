import { onboardingOpenTrigger } from "../onboardingOpenTrigger";
import type { OnboardingRequirements } from "../onboardingOpenTrigger/utils/shouldOpenOnLaunch";

export interface RequirementsSyncState {
	/** Answers fetched at or before this time were already handled, or belong to the last organization. */
	handledUpTo: number;
	launchChecked: boolean;
	eligibleByOrganization: Map<string, boolean>;
}

export function createRequirementsSyncState(): RequirementsSyncState {
	return {
		handledUpTo: 0,
		launchChecked: false,
		eligibleByOrganization: new Map(),
	};
}

export interface OnboardingOpen {
	trigger: "launch" | "upgrade";
	/** Claimed once per app run across windows. */
	claimKey: string;
}

export function handleRequirementsAnswer(
	state: RequirementsSyncState,
	{
		organizationId,
		requirements,
		answeredAt,
		dismissed,
		reachedFirstTask,
	}: {
		organizationId: string;
		requirements: OnboardingRequirements | null | undefined;
		answeredAt: number;
		dismissed: boolean;
		reachedFirstTask: boolean;
	},
): OnboardingOpen | null {
	if (answeredAt <= state.handledUpTo) return null;
	state.handledUpTo = answeredAt;
	if (typeof requirements?.eligible !== "boolean") return null;
	const trigger = onboardingOpenTrigger({
		requirements,
		firstAnswer: !state.launchChecked,
		wasEligible: state.eligibleByOrganization.get(organizationId) ?? null,
		dismissed,
		reachedFirstTask,
	});
	state.launchChecked = true;
	state.eligibleByOrganization.set(organizationId, requirements.eligible);
	if (!trigger) return null;
	return {
		trigger,
		claimKey:
			trigger === "launch"
				? "cloud-onboarding-launch"
				: `cloud-onboarding-upgrade:${organizationId}`,
	};
}
