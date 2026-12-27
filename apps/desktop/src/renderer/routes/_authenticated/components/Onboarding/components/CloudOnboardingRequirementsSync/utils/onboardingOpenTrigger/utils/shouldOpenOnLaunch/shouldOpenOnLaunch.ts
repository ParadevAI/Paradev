/** The steps are null when the person is not eligible. */
export interface OnboardingRequirements {
	github: boolean | null;
	environment: boolean | null;
	agent: boolean | null;
	/** Null when the API could not check; missing from an API older than the field. */
	eligible?: boolean | null;
}

/**
 * The organization has cloud, the person has no cloud workspace, and GitHub or
 * an agent is still to set up. A missing environment is set up on the first send.
 */
export function shouldOpenOnLaunch(
	requirements: OnboardingRequirements | null | undefined,
	{ dismissed }: { dismissed: boolean },
): boolean {
	if (!requirements?.eligible || dismissed) return false;
	return !requirements.github || !requirements.agent;
}
