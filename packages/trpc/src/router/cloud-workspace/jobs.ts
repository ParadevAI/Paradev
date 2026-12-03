import * as Sentry from "@sentry/core";
import { Client, type FlowControl } from "@upstash/qstash";
import { env } from "../../env";

const qstash = new Client({ token: env.QSTASH_TOKEN });

/**
 * QStash only calls public URLs, so a local API would queue a job nothing ever
 * delivers. Run it in-process there instead — still detached, so the caller
 * returns as fast as it does in production and the UI behaves the same.
 */
const isLocalApi = () =>
	/^https?:\/\/(localhost|127\.0\.0\.1)/.test(env.NEXT_PUBLIC_API_URL);

type Job<Body> = {
	path: string;
	body: Body;
	delaySeconds?: number;
	/** QStash drops a second message with the same id; local runs do not dedupe. */
	deduplicationId?: string;
	runLocally: (body: Body) => Promise<unknown>;
};

function message<Body>(args: Job<Body>) {
	return {
		url: `${env.NEXT_PUBLIC_API_URL}${args.path}`,
		body: args.body,
		headers: traceHeaders(),
		retries: 2,
		...(args.delaySeconds ? { delay: args.delaySeconds } : {}),
		...(args.deduplicationId ? { deduplicationId: args.deduplicationId } : {}),
	};
}

/**
 * Queued rather than fired off after the response: this runs on Vercel, where
 * the function is frozen the moment it replies, and an unawaited promise dies
 * with it. QStash also retries a delivery the function never finished.
 */
export async function publishCloudWorkspaceJob<Body>(
	args: Job<Body>,
): Promise<void> {
	if (isLocalApi()) {
		setTimeout(
			() => {
				args.runLocally(args.body).catch((error) => {
					console.error(`[cloud-workspace] job ${args.path} threw`, error);
				});
			},
			(args.delaySeconds ?? 0) * 1000,
		);
		return;
	}
	await qstash.publishJSON(message(args));
}

/** One QStash request; throws if QStash rejected any message in it. */
export async function publishCloudWorkspaceJobBatch<Body>(
	jobs: Job<Body>[],
	options: { retries: number; flowControl: FlowControl },
): Promise<void> {
	if (isLocalApi()) {
		for (const job of jobs) await publishCloudWorkspaceJob(job);
		return;
	}
	if (jobs.length === 0) return;
	const sent = await qstash.batchJSON(
		jobs.map((job) => ({ ...message(job), ...options })),
	);
	const rejected = sent.filter((entry) => !entry.messageId);
	if (rejected.length) {
		throw new Error(
			`QStash rejected ${rejected.length} of ${jobs.length}: ${JSON.stringify(rejected[0])}`,
		);
	}
}

/** The queuing span's `sentry-trace` and `baggage`, which QStash forwards so the job can continue its trace. */
function traceHeaders(): Record<string, string> {
	return Object.fromEntries(
		Object.entries(Sentry.getTraceData()).filter(
			(entry): entry is [string, string] => entry[1] !== undefined,
		),
	);
}
