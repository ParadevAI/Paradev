import type { CloudOnboardingStep } from "../../../../components/CloudOnboardingModal";
import type { CloudOnboardingDecision } from "../pickCloudOnboardingSteps";

export function launchOnboardingSteps(
	decision: CloudOnboardingDecision,
	{ accountsFailed }: { accountsFailed: boolean },
): "wait" | "none" | CloudOnboardingStep[] {
	if (decision.kind === "loading" || accountsFailed) return "wait";
	if (decision.kind !== "steps") return "none";
	return decision.steps.length > 0 ? decision.steps : "none";
}
