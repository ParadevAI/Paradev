import type { CloudOnboardingStep } from "renderer/routes/_authenticated/components/CloudOnboardingModal";

export type CloudOnboardingDecision =
	| { kind: "onboarded" }
	| { kind: "loading" }
	/** Everything is already set up: record onboarding as done and send. */
	| { kind: "nothing-left" }
	| { kind: "steps"; steps: CloudOnboardingStep[] };

/** Undefined inputs are still loading. */
export function pickCloudOnboardingSteps({
	onboarded,
	githubAppInstalled,
	accountsFailed,
	isAgentReady,
}: {
	onboarded: boolean | undefined;
	githubAppInstalled: boolean | undefined;
	/** The account list did not load; the account step shows the error. */
	accountsFailed: boolean;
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
		githubAppInstalled === undefined ||
		(!accountsFailed && isAgentReady === undefined)
	) {
		return { kind: "loading" };
	}
	const steps: CloudOnboardingStep[] = [];
	if (!githubAppInstalled) steps.push("github");
	if (accountsFailed || !isAgentReady) steps.push("account");
	return steps.length > 0 ? { kind: "steps", steps } : { kind: "nothing-left" };
}
