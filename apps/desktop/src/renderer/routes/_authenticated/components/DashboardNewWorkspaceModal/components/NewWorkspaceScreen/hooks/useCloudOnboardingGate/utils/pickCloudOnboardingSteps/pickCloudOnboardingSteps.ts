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
	hasAgentAccount,
	isAgentReady,
}: {
	onboarded: boolean | undefined;
	github: GitHubState | undefined;
	hasAgentAccount: boolean | undefined;
	/** Whether the agent picked for this send can run in the cloud. */
	isAgentReady: boolean | undefined;
}): CloudOnboardingDecision {
	if (onboarded === true) {
		if (isAgentReady === undefined) return { kind: "loading" };
		return isAgentReady
			? { kind: "onboarded" }
			: { kind: "steps", steps: ["account"] };
	}
	if (
		onboarded === undefined ||
		github === undefined ||
		hasAgentAccount === undefined ||
		isAgentReady === undefined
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
	if (!hasAgentAccount || !isAgentReady) steps.push("account");
	return steps.length > 0 ? { kind: "steps", steps } : { kind: "nothing-left" };
}
