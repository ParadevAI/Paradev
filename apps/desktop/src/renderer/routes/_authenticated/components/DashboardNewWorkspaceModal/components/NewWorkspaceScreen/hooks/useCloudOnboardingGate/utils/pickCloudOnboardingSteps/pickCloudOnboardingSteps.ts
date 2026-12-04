import type { CloudOnboardingStep } from "../../../../components/CloudOnboardingModal";

export type CloudOnboardingDecision =
	| { kind: "onboarded" }
	| { kind: "loading" }
	/** Everything is already set up: record onboarding as done and send. */
	| { kind: "nothing-left" }
	| { kind: "steps"; steps: CloudOnboardingStep[] };

interface GitHubState {
	appInstalled: boolean;
	accountConnected: boolean;
	/** False when the server cannot connect personal accounts at all. */
	accountAvailable: boolean;
}

/** Undefined inputs are still loading. */
export function pickCloudOnboardingSteps({
	onboarded,
	github,
	hasStartableEnvironment,
	hasAgentAccount,
}: {
	onboarded: boolean | undefined;
	github: GitHubState | undefined;
	hasStartableEnvironment: boolean | undefined;
	hasAgentAccount: boolean | undefined;
}): CloudOnboardingDecision {
	if (onboarded === true) return { kind: "onboarded" };
	if (
		onboarded === undefined ||
		github === undefined ||
		hasStartableEnvironment === undefined ||
		hasAgentAccount === undefined
	) {
		return { kind: "loading" };
	}
	const steps: CloudOnboardingStep[] = [];
	if (
		!github.appInstalled ||
		(github.accountAvailable && !github.accountConnected)
	) {
		steps.push("github");
	}
	if (!hasStartableEnvironment) steps.push("environment");
	if (!hasAgentAccount) steps.push("account");
	return steps.length > 0 ? { kind: "steps", steps } : { kind: "nothing-left" };
}
