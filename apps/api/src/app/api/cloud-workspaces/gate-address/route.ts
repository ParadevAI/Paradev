import {
	SANDBOX_PROVISIONING_STATUS,
	SANDBOX_STOPPED_STATUS,
} from "@superset/shared/sandbox/reach";
import {
	gateAddress,
	isGateKey,
} from "@superset/trpc/cloud-workspace-gate-address";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

const bodySchema = z.object({ ticket: z.string().min(1) }).strict();

export async function POST(request: Request): Promise<Response> {
	if (!(await isGateKey(request.headers.get("authorization")))) {
		return new Response(null, { status: 401 });
	}
	const body = bodySchema.safeParse(await request.json().catch(() => null));
	if (!body.success) return new Response(null, { status: 400 });
	const address = await gateAddress(body.data.ticket);
	if (typeof address === "object") return Response.json(address);
	const status = {
		refused: 403,
		unknown: 404,
		asleep: SANDBOX_STOPPED_STATUS,
		provisioning: SANDBOX_PROVISIONING_STATUS,
	}[address];
	return new Response(null, { status });
}
