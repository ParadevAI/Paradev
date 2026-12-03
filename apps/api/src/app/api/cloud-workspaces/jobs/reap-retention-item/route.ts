import * as Sentry from "@sentry/nextjs";
import {
	RETENTION_ITEM_JOB_PATH,
	type RetentionItem,
	reapRetentionItem,
} from "@superset/trpc/cloud-workspace-retention";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(
		request,
		body,
		RETENTION_ITEM_JOB_PATH,
	);
	if (rejected) return rejected;
	const outcome = await reapRetentionItem(JSON.parse(body) as RetentionItem);
	// Turbopack builds do not wrap route handlers, so nothing else flushes a failed item's event.
	await Sentry.flush(2_000).catch(() => false);
	return Response.json({ ok: true, outcome });
}
