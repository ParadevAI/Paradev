import { acceptsUserToken } from "@superset/auth/account-access";
import {
	verifyUserBearer,
	WorkerAccessUnavailable,
} from "@superset/shared/verify-jwt";
import { activeGateTicket } from "@superset/trpc/cloud-workspace-gate-address";
import { activeRealtimeTicket } from "@superset/trpc/realtime";
import { env } from "@/env";

async function isAllowed(request: Request) {
	const match = request.headers
		.get("authorization")
		?.match(/^(Bearer|Sandbox|Realtime) (\S+)$/);
	const token = match?.[2];
	if (!token) return false;
	if (match[1] === "Sandbox") return !!(await activeGateTicket(token));
	if (match[1] === "Realtime") return activeRealtimeTicket(token);
	const apiUrl = env.NEXT_PUBLIC_API_URL;
	const payload = await verifyUserBearer(token, apiUrl, [apiUrl], {
		throwOnKeyOutage: true,
	});
	return !!payload && acceptsUserToken(payload);
}

export async function POST(request: Request) {
	try {
		return new Response(null, {
			status: (await isAllowed(request)) ? 204 : 401,
			headers: { "Cache-Control": "no-store" },
		});
	} catch (error) {
		if (error instanceof WorkerAccessUnavailable) return error.getResponse();
		throw error;
	}
}
