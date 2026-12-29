import { auth } from "@superset/auth/server";
import { createCaller, createTRPCContext } from "@superset/trpc";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { z } from "zod";
import { sessionFromAdminMcpToken } from "@/trpc/context";

export const maxDuration = 300;

const bodySchema = z.object({ userId: z.uuid() });

const errorResponse = (message: string, status: number) =>
	Response.json({ error: { message } }, { status });

/** `admin.deleteUser` for the admin MCP server, which holds its caller's token and no session. */
export async function POST(request: Request): Promise<Response> {
	const session = await sessionFromAdminMcpToken(request.headers);
	if (!session) return errorResponse("Unauthorized", 401);

	const body = bodySchema.safeParse(await request.json().catch(() => null));
	if (!body.success) return errorResponse("userId must be a user id.", 400);

	const caller = createCaller(
		createTRPCContext({ session, auth, headers: request.headers }),
	);
	try {
		await caller.admin.deleteUser(body.data);
	} catch (error) {
		if (!(error instanceof TRPCError)) throw error;
		const status = getHTTPStatusCodeFromError(error);
		if (status >= 500) throw error;
		return errorResponse(error.message, status);
	}
	return Response.json({ success: true });
}
