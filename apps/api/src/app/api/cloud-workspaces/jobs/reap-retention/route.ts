import * as Sentry from "@sentry/nextjs";
import { selectCloudWorkspaceRetention } from "@superset/trpc/cloud-workspace-retention";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Private: only the "cloud-workspace-cleanup" schedule in vercel.json invokes it. */
export async function POST(): Promise<Response> {
	const outcome = await Sentry.withMonitor(
		"reap-retention",
		() => selectCloudWorkspaceRetention(),
		{ schedule: { type: "crontab", value: "*/15 * * * *" } },
	);
	// Turbopack builds do not wrap route handlers, so nothing else flushes the closing check-in.
	await Sentry.flush(2_000).catch(() => false);
	return Response.json({ ok: true, ...outcome });
}
