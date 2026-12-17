import type { CloudOnboardingStep } from "renderer/routes/_authenticated/components/CloudOnboardingModal";
import type { CloudOnboardingDecision } from "../pickCloudOnboardingSteps";

/** An onboarded person setting up another agent sees the account step too; that is not onboarding. */
export function cloudOnboardingStarted(
	onboarded: boolean | undefined,
	decision: CloudOnboardingDecision,
): { steps: CloudOnboardingStep[] } | null {
	if (onboarded !== false) return null;
	return decision.kind === "steps" ? { steps: decision.steps } : null;
}
