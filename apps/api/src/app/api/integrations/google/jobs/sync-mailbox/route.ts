import {
	canReadGmail,
	findGoogleConnectionById,
} from "@superset/trpc/integrations/google";
import { z } from "zod";
import { verifyQstashRequest } from "@/lib/verifyQstash";
import { SYNC_MAILBOX_PATH } from "../../lib/enqueueMailboxSync";
import { syncMailbox } from "../../lib/syncMailbox";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const bodySchema = z.object({ connectionId: z.string().uuid() });

export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(request, body, SYNC_MAILBOX_PATH);
	if (rejected) return rejected;

	let json: unknown;
	try {
		json = JSON.parse(body);
	} catch {
		return Response.json({ error: "Invalid JSON" }, { status: 400 });
	}
	const parsed = bodySchema.safeParse(json);
	if (!parsed.success) {
		return Response.json({ error: "Invalid payload" }, { status: 400 });
	}

	const connection = await findGoogleConnectionById(parsed.data.connectionId);
	if (
		!connection ||
		connection.disconnectedAt ||
		!canReadGmail(connection.scopes)
	) {
		return Response.json({ ok: true, skipped: "no connection" });
	}
	return Response.json({ ok: true, ...(await syncMailbox(connection)) });
}
