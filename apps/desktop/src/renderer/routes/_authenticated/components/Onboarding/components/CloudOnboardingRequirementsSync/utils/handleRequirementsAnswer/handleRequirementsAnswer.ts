import { onboardingOpenTrigger } from "../onboardingOpenTrigger";
import type { OnboardingRequirements } from "../onboardingOpenTrigger/utils/shouldOpenOnLaunch";

export interface RequirementsSyncState {
	/** Answers fetched at or before this time were already handled, or belong to the last organization. */
	handledUpTo: number;
	launchChecked: boolean;
	/** The last answer; an answer for another person or organization has no baseline to upgrade from. */
	lastAnswer: {
		userId: string;
		organizationId: string;
		eligible: boolean;
	} | null;
}

export function createRequirementsSyncState(): RequirementsSyncState {
	return {
		handledUpTo: 0,
		launchChecked: false,
		lastAnswer: null,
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
		userId,
		organizationId,
		requirements,
		answeredAt,
		dismissed,
		reachedFirstTask,
	}: {
		userId: string;
		organizationId: string;
		requirements: OnboardingRequirements | null | undefined;
		answeredAt: number;
		dismissed: boolean;
		reachedFirstTask: boolean;
	},
): OnboardingOpen | null {
	if (answeredAt <= state.handledUpTo) return null;
	state.handledUpTo = answeredAt;
	if (
		state.lastAnswer?.userId !== userId ||
		state.lastAnswer.organizationId !== organizationId
	) {
		state.lastAnswer = null;
	}
	if (typeof requirements?.eligible !== "boolean") return null;
	const trigger = onboardingOpenTrigger({
		requirements,
		firstAnswer: !state.launchChecked,
		wasEligible: state.lastAnswer?.eligible ?? null,
		dismissed,
		reachedFirstTask,
	});
	state.launchChecked = true;
	state.lastAnswer = {
		userId,
		organizationId,
		eligible: requirements.eligible,
	};
	if (!trigger) return null;
	return {
		trigger,
		claimKey:
			trigger === "launch"
				? "cloud-onboarding-launch"
				: `cloud-onboarding-upgrade:${organizationId}`,
	};
}
