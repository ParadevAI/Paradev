import { type QueryAnswer, queryAnswer } from "@/lib/query";

export type SendReadiness =
	| "waiting"
	| "projectsFailed"
	| "environmentsFailed"
	| "ready";

export function sendReadiness({
	hasTarget,
	targets,
	environments,
}: {
	hasTarget: boolean;
	/** Whether the place's projects could be read. */
	targets: QueryAnswer;
	/** The environments a Cloud send picks from; null when it runs on a host. */
	environments: { isLoading: boolean; isLoadingError: boolean } | null;
}): SendReadiness {
	if (!hasTarget) {
		if (targets === "loading") return "waiting";
		return targets === "failed" ? "projectsFailed" : "ready";
	}
	if (!environments) return "ready";
	const answer = queryAnswer([environments]);
	if (answer === "loading") return "waiting";
	return answer === "failed" ? "environmentsFailed" : "ready";
}
