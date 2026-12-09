import {
	type GithubPayload,
	matchableFrom,
	qualifiedEventType,
} from "../../normalizeGithubDelivery";

const CI_EVENT_TYPES = new Set(["check_run", "check_suite", "workflow_run"]);

export function isUnusedDelivery(
	eventType: string,
	payload: GithubPayload,
): boolean {
	if (!CI_EVENT_TYPES.has(eventType)) return false;
	if ((payload.check_run?.pull_requests?.length ?? 0) > 0) return false;
	const qualified = qualifiedEventType(eventType, payload);
	return matchableFrom(payload, qualified, null, null).names.length === 0;
}
