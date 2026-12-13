import { cloudTrpcClient } from "renderer/lib/cloud-trpc";
import { isTelemetryEnabled } from "renderer/lib/telemetry";
import type { OnboardingRequirement } from "../alreadyMetRequirements";

/** Sent through the API, which adds who met the step (`how`). */
export function reportOnboardingRequirement(
	step: OnboardingRequirement,
	properties: {
		via: "onboarding" | "product";
		agent?: string;
		method?: string;
	},
): void {
	if (!isTelemetryEnabled()) return;
	void cloudTrpcClient.analytics.captureEvent
		.mutate({
			source: "desktop",
			event: "onboarding_requirement_met",
			properties: { flow: "pro", step, requirements_version: 1, ...properties },
		})
		.catch(() => {});
}
