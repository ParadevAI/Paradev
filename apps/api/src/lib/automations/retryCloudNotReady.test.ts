import { describe, expect, test } from "bun:test";
import type { DispatchOutcome } from "@superset/trpc/automation-dispatch";
import type { RunPayload } from "@/app/api/automations/runPayloadSchema";
import { type RetryMessage, retryCloudNotReady } from "./retryCloudNotReady";

const EVENT_RUN = {
	automationId: "00000000-0000-4000-8000-000000000001",
	triggerId: "00000000-0000-4000-8000-000000000002",
	eventId: "00000000-0000-4000-8000-000000000003",
} satisfies RunPayload;

const notReady = (retryable: boolean): DispatchOutcome => ({
	status: "dispatch_failed",
	runId: "run_1",
	error:
		"dispatch: the cloud workspace should have started but did not answer within 30 seconds",
	errorCode: "cloud_not_ready",
	retryable,
});

describe("retryCloudNotReady", () => {
	const queued = (payload: RunPayload, outcome: DispatchOutcome) => {
		const messages: RetryMessage[] = [];
		return retryCloudNotReady({
			payload,
			outcome,
			delaySeconds: 7,
			publish: async (message) => {
				messages.push(message);
			},
		}).then((retried) => ({ retried, messages }));
	};

	test("queues the same run once more, after the delay it is given, through the dispatch route", async () => {
		const { retried, messages } = await queued(EVENT_RUN, notReady(true));

		expect(retried).toBe(true);
		expect(messages).toEqual([
			{
				url: `https://api.test/api/automations/dispatch/${EVENT_RUN.automationId}`,
				body: { ...EVENT_RUN, retry: true },
				delay: 7,
				deduplicationId: `${EVENT_RUN.triggerId}_${EVENT_RUN.eventId}_retry`,
				retries: 2,
				failureCallback: "https://api.test/api/automations/run-failed",
			},
		]);
	});

	test("keys a scheduled run's retry on its automation and due minute", async () => {
		const scheduled = {
			automationId: EVENT_RUN.automationId,
			scheduledFor: "2026-12-12T09:00:00.000Z",
		} satisfies RunPayload;
		const { messages } = await queued(scheduled, notReady(true));

		expect(messages[0]?.deduplicationId).toBe(
			`${EVENT_RUN.automationId}_${Date.parse(scheduled.scheduledFor)}_retry`,
		);
		expect(messages[0]?.body).toEqual({ ...scheduled, retry: true });
	});

	test("never retries a retry, a failure after the agent may have been sent, or any other failure", async () => {
		const outcomes = [
			await queued({ ...EVENT_RUN, retry: true }, notReady(true)),
			await queued(EVENT_RUN, notReady(false)),
			await queued(EVENT_RUN, {
				...notReady(true),
				errorCode: "cloud_usage_limit_reached",
			}),
			await queued(EVENT_RUN, { status: "dispatched", runId: "run_1" }),
		];

		expect(outcomes).toEqual(
			outcomes.map(() => ({ retried: false, messages: [] })),
		);
	});
});
