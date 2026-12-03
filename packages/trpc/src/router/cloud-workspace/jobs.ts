import * as Sentry from "@sentry/core";
import { Client, type FlowControl } from "@upstash/qstash";
import { env } from "../../env";

const qstash = new Client({ token: env.QSTASH_TOKEN });

/**
 * QStash only calls public URLs, so a local API would queue a job nothing ever
 * delivers. Run it in-process there instead — still detached, so the caller
 * returns as fast as it does in production and the UI behaves the same.
 */
const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(
	env.NEXT_PUBLIC_API_URL,
);

type Job<Body> = {
	path: string;
	body: Body;
	delaySeconds?: number;
	/** QStash drops a second message with the same id; local runs do not dedupe. */
	deduplicationId?: string;
	flowControl?: FlowControl;
	retries?: number;
	runLocally: (body: Body) => Promise<unknown>;
};

function runLocally<Body>(job: Job<Body>): void {
	setTimeout(
		() => {
			job.runLocally(job.body).catch((error) => {
				console.error(`[cloud-workspace] job ${job.path} threw`, error);
			});
		},
		(job.delaySeconds ?? 0) * 1000,
	);
}

function toMessage<Body>(job: Job<Body>) {
	return {
		url: `${env.NEXT_PUBLIC_API_URL}${job.path}`,
		body: job.body,
		headers: traceHeaders(),
		retries: job.retries ?? 2,
		...(job.delaySeconds ? { delay: job.delaySeconds } : {}),
		...(job.deduplicationId ? { deduplicationId: job.deduplicationId } : {}),
		...(job.flowControl ? { flowControl: job.flowControl } : {}),
	};
}

/**
 * Queued rather than fired off after the response: this runs on Vercel, where
 * the function is frozen the moment it replies, and an unawaited promise dies
 * with it. QStash also retries a delivery the function never finished.
 */
export async function publishCloudWorkspaceJob<Body>(
	job: Job<Body>,
): Promise<void> {
	if (isLocalApi) return runLocally(job);
	await qstash.publishJSON(toMessage(job));
}

/** Many jobs in one QStash request. */
export async function publishCloudWorkspaceJobs<Body>(
	jobs: Job<Body>[],
): Promise<void> {
	if (isLocalApi) return jobs.forEach(runLocally);
	if (jobs.length) await qstash.batchJSON(jobs.map(toMessage));
}

/** The queuing span's `sentry-trace` and `baggage`, which QStash forwards so the job can continue its trace. */
function traceHeaders(): Record<string, string> {
	return Object.fromEntries(
		Object.entries(Sentry.getTraceData()).filter(
			(entry): entry is [string, string] => entry[1] !== undefined,
		),
	);
}
