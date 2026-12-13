export interface RequirementState {
	organizationId: string | null;
	met: boolean | undefined;
}

/**
 * The `via` of a requirement that is met now and was not at the last state
 * seen, or null. One still loading when onboarding started was met before it.
 */
export function viaWhenMet({
	previous,
	current,
	onboardingIn,
	loadingAtStartIn,
}: {
	previous: RequirementState;
	current: RequirementState;
	onboardingIn: string | null;
	loadingAtStartIn: string | null;
}): "onboarding" | "product" | null {
	const { organizationId } = current;
	if (!organizationId || !current.met) return null;
	if (previous.organizationId !== organizationId) return null;
	if (previous.met === false) {
		return organizationId === onboardingIn ? "onboarding" : "product";
	}
	if (previous.met === undefined && organizationId === loadingAtStartIn) {
		return "product";
	}
	return null;
}
