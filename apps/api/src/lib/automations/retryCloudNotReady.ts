import type { DispatchOutcome } from "@superset/trpc/automation-dispatch";
import type { RunPayload } from "@/app/api/automations/runPayloadSchema";
import { env } from "@/env";

/** Long enough for a box that missed the 30 s deadline to finish waking. */
export const CLOUD_NOT_READY_RETRY_DELAY_S = 60;

export type RetryMessage = {
	url: string;
	body: RunPayload;
	delay: number;
	deduplicationId: string;
	retries: number;
	failureCallback: string;
};

/**
 * Queues one more attempt at a run that failed because its cloud workspace was not ready
 * before any agent was sent. A retry is never retried again. Returns whether it queued one.
 */
export async function retryCloudNotReady({
	payload,
	outcome,
	publish,
	delaySeconds = CLOUD_NOT_READY_RETRY_DELAY_S,
}: {
	payload: RunPayload;
	outcome: DispatchOutcome;
	publish: (message: RetryMessage) => Promise<unknown>;
	delaySeconds?: number;
}): Promise<boolean> {
	if (payload.retry) return false;
	if (outcome.status !== "dispatch_failed") return false;
	if (outcome.errorCode !== "cloud_not_ready" || !outcome.retryable) {
		return false;
	}
	const cause =
		"scheduledFor" in payload
			? `${payload.automationId}_${Date.parse(payload.scheduledFor)}`
			: `${payload.triggerId}_${payload.eventId}`;
	await publish({
		url: `${env.NEXT_PUBLIC_API_URL}/api/automations/dispatch/${payload.automationId}`,
		body: { ...payload, retry: true },
		delay: delaySeconds,
		deduplicationId: `${cause}_retry`,
		retries: 2,
		failureCallback: `${env.NEXT_PUBLIC_API_URL}/api/automations/run-failed`,
	});
	return true;
}
