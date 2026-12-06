import * as Sentry from "@sentry/nextjs";
import type { CloudWorkspaceJobMessage } from "@superset/trpc/cloud-workspace-jobs";
import { handleCallback } from "@vercel/queue";
import { runCloudWorkspaceJob } from "@/lib/cloud-workspace-jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = handleCallback(
	async (message: CloudWorkspaceJobMessage, { deliveryCount }) => {
		try {
			await runCloudWorkspaceJob(message);
		} catch (error) {
			// The queue has no dead-letter queue: after maxDeliveries this event is all that is left.
			Sentry.captureException(error, {
				tags: { job: message.path },
				extra: { deliveryCount, body: message.body },
			});
			throw error;
		} finally {
			// Turbopack builds do not wrap route handlers, so nothing else flushes a failed job's event.
			await Sentry.flush(2_000);
		}
	},
);
