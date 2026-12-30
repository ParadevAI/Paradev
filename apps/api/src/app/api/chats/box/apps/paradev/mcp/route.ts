import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
	createMcpServer,
	McpOwnerError,
	mcpContextForUser,
} from "@superset/mcp";
import { chatsBoxParadevCaller, recordAppCall } from "@superset/trpc/chats-box";
import { after } from "next/server";
import { env } from "@/env";

/** Paradev's own tools for a Dev's box, run as its owner, or as the member who turned Paradev on for a group's Dev. */
async function handle(request: Request): Promise<Response> {
	const caller = await chatsBoxParadevCaller(request);
	if (caller instanceof Response) return caller;
	let context: Awaited<ReturnType<typeof mcpContextForUser>>;
	try {
		context = await mcpContextForUser({
			userId: caller.ownerUserId,
			organizationId: caller.organizationId,
			clientLabel: "dev",
			relayUrl: env.RELAY_URL,
			realtimeUrl: env.REALTIME_URL,
		});
	} catch (error) {
		console.error("[chats] a Dev's owner could not be used:", error);
		return error instanceof McpOwnerError
			? Response.json(
					{
						code: "forbidden",
						message:
							"The person whose access this Dev uses can't be used in this organization",
					},
					{ status: 403 },
				)
			: Response.json(
					{
						code: "unavailable",
						message: "Paradev's tools couldn't be opened just now",
					},
					{ status: 502 },
				);
	}
	const server = createMcpServer({
		onToolCall: (event) => {
			after(() =>
				recordAppCall(caller, {
					tool: event.toolName,
					ok: event.success,
					result: event.result,
				}).catch((error: unknown) =>
					console.error(
						"[chats] a Dev's Paradev call was not recorded:",
						error,
					),
				),
			);
		},
	});
	const transport = new WebStandardStreamableHTTPServerTransport();
	await server.connect(transport);
	return transport.handleRequest(request, {
		authInfo: {
			token: context.bearerToken,
			clientId: context.source,
			scopes: ["mcp:full"],
			extra: { mcpContext: context },
		},
	});
}

export const maxDuration = 300;

export { handle as GET, handle as POST, handle as DELETE };
