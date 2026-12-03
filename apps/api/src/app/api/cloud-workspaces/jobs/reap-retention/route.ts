import * as Sentry from "@sentry/nextjs";
import {
	RETENTION_JOB_PATH,
	selectCloudWorkspaceRetention,
} from "@superset/trpc/cloud-workspace-retention";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Run every 15 minutes by a QStash schedule in the Upstash console; it only selects and queues. */
export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(request, body, RETENTION_JOB_PATH);
	if (rejected) return rejected;

	const outcome = await Sentry.withMonitor(
		"reap-retention",
		() => selectCloudWorkspaceRetention(),
		{ schedule: { type: "crontab", value: "*/15 * * * *" } },
	);
	// Turbopack builds do not wrap route handlers, so nothing else flushes the closing check-in.
	await Sentry.flush(2_000).catch(() => false);
	return Response.json({ ok: true, ...outcome });
}
