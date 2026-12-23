import { cloudTrpcClient } from "renderer/lib/cloud-trpc";

/** The API sends a step's event the first time it sees the step met, so asking right after a step finishes credits it to `via`. */
export function recheckOnboardingRequirements(
	via: "onboarding" | "product",
): void {
	void cloudTrpcClient.onboarding.requirements.query({ via }).catch(() => {});
}
