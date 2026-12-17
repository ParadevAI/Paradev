import type { CloudOnboardingStep } from "renderer/routes/_authenticated/components/CloudOnboardingModal";
import type { CloudOnboardingDecision } from "../pickCloudOnboardingSteps";

/** What the send does next: go on, wait for the checks, or stop for the modal. */
export function applyCloudOnboardingDecision(
	decision: CloudOnboardingDecision,
	{
		markOnboarded,
		openOnboarding,
	}: {
		markOnboarded: () => void;
		openOnboarding: (steps: CloudOnboardingStep[]) => void;
	},
): "send" | "wait" | "stop" {
	switch (decision.kind) {
		case "onboarded":
			return "send";
		case "loading":
			return "wait";
		case "nothing-left":
			markOnboarded();
			return "send";
		case "steps":
			openOnboarding(decision.steps);
			return "stop";
	}
}
