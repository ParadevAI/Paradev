import * as Sentry from "@sentry/nextjs";
import { armMissedChatTasks } from "@superset/trpc/chats-box";
import { reconcileCloudWorkspaces } from "@superset/trpc/cloud-workspace-sandbox-expiry";
import { renewExpiringSnapshots } from "@superset/trpc/cloud-workspace-snapshot-renewal";
import {
	isProductionDeployment,
	queueDailyBuilds,
} from "@superset/trpc/environment-build";
import { renewChatgptSignIns } from "@superset/trpc/lib/sandbox";
import { renewGmailWatches } from "@/app/api/integrations/google/jobs/renew-watches/route";
import { enforceIngestRetention } from "./jobs/enforceIngestRetention";
import { evaluateAutomationSchedules } from "./jobs/evaluateAutomationSchedules";
import { maintainIngestPartitions } from "./jobs/maintainIngestPartitions";
import { purgeExpiredDeletions } from "./jobs/purgeExpiredDeletions";
import { refreshLinearTokens } from "./jobs/refreshLinearTokens";
import { renewTeamsSubscriptions } from "./jobs/renewTeamsSubscriptions";
import { suspendIcedIntegrations } from "./jobs/suspendIcedIntegrations";
import { sweepAbandonedLinearDeliveries } from "./jobs/sweepAbandonedLinearDeliveries/sweepAbandonedLinearDeliveries";
import { sweepFiles } from "./jobs/sweepFiles";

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
	// A preview shares production's database but not its Vercel project, so it cannot see these boxes.
	"cloud-workspace-snapshot-renewal": {
		cron: "45 6 * * *",
		run: () => renewExpiringSnapshots(),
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
	// A preview holds a copy of production's tasks: it would start their Devs' work again.
	"chats-arm-tasks": {
		cron: "*/5 * * * *",
		run: () => armMissedChatTasks(),
		productionOnly: true,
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
	"files-sweep": {
		cron: "0 * * * *",
		run: () => sweepFiles(),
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
	"teams-renew-subscriptions": {
		cron: "0 * * * *",
		run: () => renewTeamsSubscriptions(),
		productionOnly: true,
	},
	"google-renew-watches": {
		cron: "0 6 * * *",
		run: () => renewGmailWatches(),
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
