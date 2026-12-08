import type { CloudOnboardingStep } from "../../../../components/CloudOnboardingModal";
import type { CloudOnboardingDecision } from "../pickCloudOnboardingSteps";

/** An onboarded person setting up another agent sees the account step too; that is not onboarding. */
export function cloudOnboardingStarted(
	onboarded: boolean | undefined,
	decision: CloudOnboardingDecision,
): { steps: CloudOnboardingStep[] } | null {
	if (onboarded !== false) return null;
	if (decision.kind === "steps") return { steps: decision.steps };
	if (decision.kind === "nothing-left") return { steps: [] };
	return null;
}
