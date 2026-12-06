import * as Sentry from "@sentry/core";
import { Client } from "@upstash/qstash";
import { send } from "@vercel/queue";
import { env } from "../../env";

const qstash = new Client({ token: env.QSTASH_TOKEN });

const CLOUD_WORKSPACE_JOBS_TOPIC = "cloud-workspace-jobs";

export interface CloudWorkspaceJobMessage {
	path: string;
	body: unknown;
	/** A queue handler gets no request headers, so the trace rides in the payload. */
	trace: ReturnType<typeof Sentry.getTraceData>;
}

/**
 * Neither queue delivers to a local API, so a job queued there would never
 * run. Run it in-process instead — still detached, so the caller returns as
 * fast as it does in production and the UI behaves the same.
 */
const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(
	env.NEXT_PUBLIC_API_URL,
);

interface Job<Body> {
	path: string;
	body: Body;
	delaySeconds?: number;
	/** QStash drops a second message with the same id; local runs do not dedupe. */
	deduplicationId?: string;
	runLocally: (body: Body) => Promise<unknown>;
}

function runLocally<Body>(args: Job<Body>): void {
	setTimeout(
		() => {
			args.runLocally(args.body).catch((error) => {
				console.error(`[cloud-workspace] job ${args.path} threw`, error);
			});
		},
		(args.delaySeconds ?? 0) * 1000,
	);
}

/**
 * Queued rather than fired off after the response: this runs on Vercel, where
 * the function is frozen the moment it replies, and an unawaited promise dies
 * with it. The queue also retries a delivery the function never finished. It
 * delivers to the deployment that sent it, so keep delays short.
 */
export async function queueCloudWorkspaceJob<Body>(
	args: Omit<Job<Body>, "deduplicationId">,
): Promise<void> {
	if (isLocalApi) return runLocally(args);
	await send(
		CLOUD_WORKSPACE_JOBS_TOPIC,
		{
			path: args.path,
			body: args.body,
			trace: Sentry.getTraceData(),
		} satisfies CloudWorkspaceJobMessage,
		args.delaySeconds ? { delaySeconds: args.delaySeconds } : {},
	);
}

export async function publishCloudWorkspaceJob<Body>(
	args: Job<Body>,
): Promise<void> {
	if (isLocalApi) return runLocally(args);
	await qstash.publishJSON({
		url: `${env.NEXT_PUBLIC_API_URL}${args.path}`,
		body: args.body,
		headers: traceHeaders(),
		retries: 2,
		...(args.delaySeconds ? { delay: args.delaySeconds } : {}),
		...(args.deduplicationId ? { deduplicationId: args.deduplicationId } : {}),
	});
}

/** The queuing span's `sentry-trace` and `baggage`, which QStash forwards so the job can continue its trace. */
function traceHeaders(): Record<string, string> {
	return Object.fromEntries(
		Object.entries(Sentry.getTraceData()).filter(
			(entry): entry is [string, string] => entry[1] !== undefined,
		),
	);
}
