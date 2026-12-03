import {
	RETENTION_ITEM_JOB_PATH,
	type RetentionItem,
	reapRetentionItem,
} from "@superset/trpc/cloud-workspace-retention";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** One item the cleanup job's select queued; a throw answers 500 and QStash retries it. */
export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(
		request,
		body,
		RETENTION_ITEM_JOB_PATH,
	);
	if (rejected) return rejected;
	const outcome = await reapRetentionItem(JSON.parse(body) as RetentionItem);
	return Response.json({ ok: true, outcome });
}
