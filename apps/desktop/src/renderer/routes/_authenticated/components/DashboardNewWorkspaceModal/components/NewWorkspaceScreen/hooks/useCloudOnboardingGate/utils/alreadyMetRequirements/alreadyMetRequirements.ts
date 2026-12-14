export type OnboardingRequirement = "github" | "environment" | "agent";

export function alreadyMetRequirements({
	appInstalled,
	hasAgentAccount,
	hasEnvironment,
}: {
	appInstalled: boolean;
	hasAgentAccount: boolean;
	hasEnvironment: boolean | undefined;
}): OnboardingRequirement[] {
	return [
		...(appInstalled ? (["github"] as const) : []),
		...(hasEnvironment ? (["environment"] as const) : []),
		...(hasAgentAccount ? (["agent"] as const) : []),
	];
}
