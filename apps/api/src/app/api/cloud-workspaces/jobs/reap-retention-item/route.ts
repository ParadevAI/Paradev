import * as Sentry from "@sentry/nextjs";
import {
	type RetentionItem,
	reapRetentionItem,
} from "@superset/trpc/cloud-workspace-retention";
import { handleCallback } from "@vercel/queue";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = handleCallback(
	async (item: RetentionItem) => {
		await reapRetentionItem(item);
		// Turbopack builds do not wrap route handlers, so nothing else flushes a failed item's event.
		await Sentry.flush(2_000).catch(() => false);
	},
	{
		retry: (error, { messageId }) => {
			console.error(`[cleanup] item ${messageId} threw, dropped`, error);
			Sentry.captureException(error, { extra: { messageId } });
			return { acknowledge: true };
		},
	},
);
