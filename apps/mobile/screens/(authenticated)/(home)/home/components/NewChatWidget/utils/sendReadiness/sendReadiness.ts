import { queryAnswer } from "@/lib/query";

export type SendReadiness = "waiting" | "environmentsFailed" | "ready";

export function sendReadiness({
	hasTarget,
	targetsResolving,
	environments,
}: {
	hasTarget: boolean;
	targetsResolving: boolean;
	/** The environments a Cloud send picks from; null when it runs on a host. */
	environments: { isLoading: boolean; isLoadingError: boolean } | null;
}): SendReadiness {
	if (!hasTarget) return targetsResolving ? "waiting" : "ready";
	if (!environments) return "ready";
	const answer = queryAnswer([environments]);
	if (answer === "loading") return "waiting";
	return answer === "failed" ? "environmentsFailed" : "ready";
}
