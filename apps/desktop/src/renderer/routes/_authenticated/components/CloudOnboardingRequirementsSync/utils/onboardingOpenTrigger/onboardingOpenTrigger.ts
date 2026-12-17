import {
	type OnboardingRequirements,
	shouldOpenOnLaunch,
} from "./utils/shouldOpenOnLaunch";

/**
 * `launch` on the first answer after the app starts. `upgrade` when the active
 * organization was not eligible earlier in this session and now is.
 */
export function onboardingOpenTrigger({
	requirements,
	firstAnswer,
	wasEligible,
	dismissed,
	reachedFirstTask,
}: {
	requirements: OnboardingRequirements | null | undefined;
	firstAnswer: boolean;
	/** The last answer for this organization in this session; null if none. */
	wasEligible: boolean | null;
	dismissed: boolean;
	/** Stops the open on app start, not the one after an upgrade. */
	reachedFirstTask: boolean;
}): "launch" | "upgrade" | null {
	if (!shouldOpenOnLaunch(requirements, { dismissed })) return null;
	if (firstAnswer) return reachedFirstTask ? null : "launch";
	return wasEligible === false ? "upgrade" : null;
}
