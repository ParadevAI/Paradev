export interface StoredCheck {
	name: string;
	status: string;
	conclusion: string | null;
	detailsUrl?: string;
	checkRunId?: string;
	updatedAt?: string;
}

export type ChecksStatus = "none" | "pending" | "success" | "failure";

export interface IncomingCheckRun {
	id: number;
	name: string;
	status: string;
	conclusion: string | null;
	details_url?: string | null;
	started_at: string | null;
	completed_at: string | null;
}

export function checksStatusOf(checks: StoredCheck[]): ChecksStatus {
	const hasFailure = checks.some(
		(c) =>
			c.conclusion === "failure" ||
			c.conclusion === "timed_out" ||
			c.conclusion === "action_required",
	);
	if (hasFailure) return "failure";
	if (checks.some((c) => c.status !== "completed")) return "pending";
	return checks.length > 0 ? "success" : "none";
}

export function mergeCheckRun(
	current: StoredCheck[],
	checkRun: IncomingCheckRun,
): { checks: StoredCheck[]; checksStatus: ChecksStatus; changed: boolean } {
	const incoming: StoredCheck = {
		name: checkRun.name,
		status: checkRun.status,
		conclusion: checkRun.conclusion,
		detailsUrl: checkRun.details_url ?? undefined,
		checkRunId: String(checkRun.id),
		updatedAt: checkRun.completed_at ?? checkRun.started_at ?? undefined,
	};
	const index = current.findIndex((c) => c.name === checkRun.name);

	const checks =
		index >= 0
			? current.map((c, i) => (i === index ? incoming : c))
			: [...current, incoming];
	return { checks, checksStatus: checksStatusOf(checks), changed: true };
}
