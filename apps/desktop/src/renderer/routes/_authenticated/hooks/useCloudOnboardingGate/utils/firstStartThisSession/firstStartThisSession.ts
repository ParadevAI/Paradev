import type { CloudOnboardingTrigger } from "../../useCloudOnboardingGate";
import { firstThisSession } from "../firstThisSession";

export function firstStartThisSession(
	organizationId: string,
	trigger: CloudOnboardingTrigger,
): boolean {
	return firstThisSession(`${organizationId}:started:${trigger}`);
}
