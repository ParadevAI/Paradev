import * as Sentry from "@sentry/nextjs";
import { reconcileCloudWorkspaces } from "@superset/trpc/cloud-workspace-sandbox-expiry";
import {
	isProductionDeployment,
	queueDailyBuilds,
} from "@superset/trpc/environment-build";
import { requestEverySourceSync } from "@superset/trpc/lib/organization-plugins";
import { renewChatgptSignIns } from "@superset/trpc/lib/sandbox";
import { purgeExpiredDeletions } from "@/app/api/account/jobs/purge-expired-deletions/route";
import { evaluateAutomationSchedules } from "@/app/api/automations/evaluate/route";
import { enforceIngestRetention } from "@/app/api/ingest/jobs/enforce-retention/route";
import { maintainIngestPartitions } from "@/app/api/ingest/jobs/maintain-partitions/route";
import { suspendIcedIntegrations } from "@/app/api/integrations/jobs/suspend/route";
import { refreshLinearTokens } from "@/app/api/integrations/linear/jobs/refresh-tokens/route";
import { sweepAbandonedLinearDeliveries } from "@/app/api/integrations/linear/jobs/sweep-abandoned/route";
import { renewTeamsSubscriptions } from "@/app/api/integrations/microsoft-teams/jobs/renew-subscriptions/route";
import { verifyQstashRequest } from "@/lib/verifyQstash";

// Cloudflare returns 524 after ~100s of silence and QStash then retries, so
// a run stops early; the next run takes the rest.
const RENEW_BUDGET_MS = 60_000;

/** Keyed by the schedule name in vercel.json, which is also the Sentry monitor slug. */
const scheduledJobs: Record<
	string,
	{
		cron: string;
		run: () => Promise<object>;
		productionOnly?: true;
		monitor?: { checkinMargin: number; failureIssueThreshold: number };
	}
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
	"purge-expired-deletions": {
		cron: "0 6 * * *",
		run: () => purgeExpiredDeletions(),
		productionOnly: true,
	},
	"automations-evaluate": {
		cron: "* * * * *",
		run: () => evaluateAutomationSchedules(),
		productionOnly: true,
		// Every minute, not retried, up to a minute of jitter: one late or failed tick is not an outage.
		monitor: { checkinMargin: 3, failureIssueThreshold: 3 },
	},
	"ingest-enforce-retention": {
		cron: "*/5 * * * *",
		run: () => enforceIngestRetention(),
	},
	"ingest-maintain-partitions": {
		cron: "0 3 * * *",
		run: () => maintainIngestPartitions(),
	},
	"integrations-suspend": {
		cron: "0 * * * *",
		run: () => suspendIcedIntegrations(),
		productionOnly: true,
	},
	"linear-refresh-tokens": {
		cron: "0 * * * *",
		run: () => refreshLinearTokens(),
		productionOnly: true,
	},
	"linear-sweep-abandoned": {
		cron: "*/5 * * * *",
		run: () => sweepAbandonedLinearDeliveries(),
		productionOnly: true,
	},
	// A preview would rotate the source admins' production GitHub refresh tokens on its copy of the data.
	"organization-plugins-sync": {
		cron: "0 * * * *",
		run: () => requestEverySourceSync(),
		productionOnly: true,
	},
	"teams-renew-subscriptions": {
		cron: "0 * * * *",
		run: () => renewTeamsSubscriptions(),
		productionOnly: true,
	},
};

export async function runScheduledJob(name: string): Promise<Response> {
	const job = scheduledJobs[name];
	if (!job) throw new Error(`no scheduled job named "${name}"`);
	if (job.productionOnly && !isProductionDeployment()) {
		return Response.json({ ok: true, enabled: false });
	}
	try {
		const outcome = await Sentry.withMonitor(
			name,
			async () => {
				const result = await job.run();
				if (result instanceof Response && !result.ok) {
					throw new Error(
						`${name} answered ${result.status}: ${await result.text()}`,
					);
				}
				return result;
			},
			{ schedule: { type: "crontab", value: job.cron }, ...job.monitor },
		);
		return outcome instanceof Response
			? outcome
			: Response.json({ ok: true, ...outcome });
	} finally {
		// Turbopack builds do not wrap route handlers, so nothing else flushes the closing check-in.
		await Sentry.flush(2_000).catch(() => false);
	}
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
