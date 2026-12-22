import type { CloudOnboardingStep } from "renderer/routes/_authenticated/components/CloudOnboardingModal";
import type { CloudOnboardingDecision } from "../pickCloudOnboardingSteps";

const ALL_STEPS: CloudOnboardingStep[] = ["github", "account"];

export function launchOnboardingSteps(
	decision: CloudOnboardingDecision,
	{
		accountsFailed,
		userAsked = false,
	}: {
		accountsFailed: boolean;
		/** The person opened it; with a failed account load, the account step shows the error. */
		userAsked?: boolean;
	},
): "wait" | "none" | CloudOnboardingStep[] {
	if (decision.kind === "loading") return "wait";
	if (accountsFailed) return userAsked ? ALL_STEPS : "wait";
	if (decision.kind !== "steps") return "none";
	return decision.steps.length > 0 ? ALL_STEPS : "none";
}
