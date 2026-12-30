import {
	checkPushReceipts,
	PUSH_RECEIPTS_JOB_PATH,
	pushReceiptsJobSchema,
} from "@superset/trpc/lib/push";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export const dynamic = "force-dynamic";

/** Drops the push tokens that Apple or Google reported as dead. */
export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(
		request,
		body,
		PUSH_RECEIPTS_JOB_PATH,
	);
	if (rejected) return rejected;

	const parsed = pushReceiptsJobSchema.safeParse(JSON.parse(body));
	if (!parsed.success) {
		console.error("[push/receipts] invalid payload", parsed.error);
		return Response.json({ error: "Invalid payload" }, { status: 400 });
	}
	await checkPushReceipts(parsed.data);
	return Response.json({ ok: true });
}
