export interface OnboardingRequirements {
	github: boolean;
	environment: boolean;
	agent: boolean;
	/** Missing from an API older than the field. */
	eligible?: boolean;
}

/** The organization has cloud, the person has no cloud workspace, and a step is still to do. */
export function shouldOpenOnLaunch(
	requirements: OnboardingRequirements | null | undefined,
	{ dismissed }: { dismissed: boolean },
): boolean {
	if (!requirements?.eligible || dismissed) return false;
	return (
		!requirements.github || !requirements.environment || !requirements.agent
	);
}
