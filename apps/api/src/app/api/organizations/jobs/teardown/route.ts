import {
	ORGANIZATION_TEARDOWN_JOB_PATH,
	runOrganizationTeardownJob,
} from "@superset/trpc/organization-teardown";
import { z } from "zod";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const payloadSchema = z.object({ organizationId: z.string().uuid() }).strict();

/** Continues deleting an organization's cloud data, one budget per run. */
export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(
		request,
		body,
		ORGANIZATION_TEARDOWN_JOB_PATH,
	);
	if (rejected) return rejected;

	const parsed = payloadSchema.safeParse(JSON.parse(body));
	if (!parsed.success) {
		return Response.json({ error: "Invalid payload" }, { status: 400 });
	}
	const outcome = await runOrganizationTeardownJob(parsed.data);
	console.info("[organizations/teardown]", parsed.data, outcome);
	return Response.json({ ok: true, outcome });
}
