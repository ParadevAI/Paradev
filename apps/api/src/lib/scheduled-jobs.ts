import * as Sentry from "@sentry/nextjs";
import { reconcileCloudWorkspaces } from "@superset/trpc/cloud-workspace-sandbox-expiry";
import {
	isProductionDeployment,
	queueDailyBuilds,
} from "@superset/trpc/environment-build";
import { renewChatgptSignIns } from "@superset/trpc/lib/sandbox";
import { verifyQstashRequest } from "@/lib/verifyQstash";

// Cloudflare returns 524 after ~100s of silence and QStash then retries, so
// a run stops early; the next run takes the rest.
const RENEW_BUDGET_MS = 60_000;

/** Keyed by the schedule name in vercel.json, which is also the Sentry monitor slug. */
const scheduledJobs: Record<
	string,
	{ cron: string; run: () => Promise<object>; productionOnly?: true }
> = {
	"reconcile-usage": {
		cron: "*/30 * * * *",
		run: () => reconcileCloudWorkspaces(),
	},
	// A preview shares production's database: its refresh would spend production's single-use tokens.
	"renew-chatgpt-sign-ins": {
		cron: "0 * * * *",
		run: () => renewChatgptSignIns({ deadline: Date.now() + RENEW_BUDGET_MS }),
		productionOnly: true,
	},
	// A preview would build production's environments on the copy of its data.
	"environment-daily-builds": {
		cron: "0 9 * * *",
		run: () => queueDailyBuilds(),
		productionOnly: true,
	},
};

export async function runScheduledJob(name: string): Promise<Response> {
	const job = scheduledJobs[name];
	if (!job) throw new Error(`no scheduled job named "${name}"`);
	if (job.productionOnly && !isProductionDeployment()) {
		return Response.json({ ok: true, enabled: false });
	}
	const outcome = await Sentry.withMonitor(name, job.run, {
		schedule: { type: "crontab", value: job.cron },
	});
	// Turbopack builds do not wrap route handlers, so nothing else flushes the closing check-in.
	await Sentry.flush(2_000).catch(() => false);
	return Response.json({ ok: true, ...outcome });
}

/** The Upstash console schedules, until they are removed. */
export async function receiveQstashSchedule(
	request: Request,
	name: string,
	path: string,
): Promise<Response> {
	const rejected = await verifyQstashRequest(
		request,
		await request.text(),
		path,
	);
	if (rejected) return rejected;
	return runScheduledJob(name);
}
