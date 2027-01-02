import type {
	PullRequestCheck,
	PullRequestCheckStatus,
	PullRequestChecksStatus,
} from "../pull-request";

export function checkRunStatus(
	status: string,
	conclusion: string | null,
): PullRequestCheckStatus {
	if (status !== "COMPLETED") return "pending";

	switch (conclusion) {
		case "SUCCESS":
			return "success";
		case "FAILURE":
		case "TIMED_OUT":
		case "ACTION_REQUIRED":
		case "STARTUP_FAILURE":
			return "failure";
		case "CANCELLED":
			return "cancelled";
		case "SKIPPED":
		case "NEUTRAL":
			return "skipped";
		default:
			return "pending";
	}
}

/**
 * Roll up per-check statuses into an overall PR checks status.
 * Pending outranks cancelled so in-flight runs stay yellow until everything settles;
 * once settled, a cancelled run still fails the pull request because it never produced a verdict.
 */
export function computeChecksStatus(
	checks: Pick<PullRequestCheck, "status">[],
): PullRequestChecksStatus {
	if (checks.length === 0) return "none";
	if (checks.some((check) => check.status === "failure")) return "failure";
	if (checks.some((check) => check.status === "pending")) return "pending";
	if (checks.some((check) => check.status === "cancelled")) return "failure";
	return "success";
}
