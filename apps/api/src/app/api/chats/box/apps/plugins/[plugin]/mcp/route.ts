import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { McpOwnerError, mcpContextForUser } from "@superset/mcp";
import { chatsBoxAppCaller, recordAppCall } from "@superset/trpc/chats-box";
import { pluginToolCallObserver } from "@superset/trpc/plugin-activation";
import {
	AmbiguousConnectionError,
	AmbiguousPluginError,
	buildPluginServer,
	notInstalledServer,
	PluginNotInstalledError,
	PluginTargetError,
	resolveTarget,
} from "@superset/trpc/plugins-proxy";
import { after } from "next/server";
import { env } from "@/env";

interface RouteParams {
	params: Promise<{ plugin: string }>;
}

const refused = (code: string, message: string, status: number) =>
	Response.json({ code, message }, { status });

/** The tool a JSON-RPC body calls, when it calls one. */
async function calledTool(request: Request): Promise<string | null> {
	if (request.method !== "POST") return null;
	const body = (await request
		.clone()
		.json()
		.catch(() => null)) as {
		method?: string;
		params?: { name?: unknown };
	} | null;
	return body?.method === "tools/call" && typeof body.params?.name === "string"
		? body.params.name
		: null;
}

const PARADEV_APP = "paradev";

/**
 * Whether an MCP answer, JSON or event stream, carries a failed tool result.
 * Takes its own copy of the answer, which must not have been read yet.
 */
async function toolFailed(answer: Response): Promise<boolean> {
	if (!answer.ok) return true;
	const body = await answer.text().catch(() => null);
	if (body === null) return true;
	const frames = body.trimStart().startsWith("{")
		? [body]
		: body
				.split("\n")
				.filter((line) => line.startsWith("data:"))
				.map((line) => line.slice(5));
	return frames.some((frame) => {
		try {
			const message = JSON.parse(frame) as {
				error?: unknown;
				result?: { isError?: unknown };
			};
			return message.error !== undefined || message.result?.isError === true;
		} catch {
			return false;
		}
	});
}

/** A Paradev plugin for a Dev's box, run with the connection of its owner, or of the member who turned it on for a group's Dev. */
async function handle(
	request: Request,
	{ params }: RouteParams,
): Promise<Response> {
	const { plugin } = await params;
	if (plugin === PARADEV_APP) {
		return refused("plugin_unavailable", "No such plugin", 404);
	}
	const caller = await chatsBoxAppCaller(request, plugin);
	if (caller instanceof Response) return caller;
	const tool = await calledTool(request);

	let server: Awaited<ReturnType<typeof buildPluginServer>>;
	try {
		const target = await resolveTarget({
			userId: caller.ownerUserId,
			organizationId: caller.organizationId,
			plugin,
			allowedConnectionIds: caller.connectionIds,
		});
		server = await buildPluginServer(target, {
			observe: pluginToolCallObserver({
				userId: caller.ownerUserId,
				organizationId: caller.organizationId,
				plugin: target.plugin,
				marketplace: target.marketplace,
				caller: "dev",
			}),
		});
	} catch (error) {
		if (error instanceof PluginNotInstalledError) {
			server = notInstalledServer(plugin);
		} else if (error instanceof PluginTargetError) {
			return refused("plugin_unavailable", error.message, error.status);
		} else if (
			error instanceof AmbiguousConnectionError ||
			error instanceof AmbiguousPluginError
		) {
			return refused("ambiguous", error.message, 409);
		} else {
			console.error(`[chats] a Dev's ${plugin} plugin did not open:`, error);
			return refused(
				"plugin_unavailable",
				"This plugin couldn't be opened just now",
				502,
			);
		}
	}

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
			? refused(
					"forbidden",
					"The person whose access this Dev uses can't be used in this organization",
					403,
				)
			: refused(
					"plugin_unavailable",
					"This plugin couldn't be opened just now",
					502,
				);
	}
	const transport = new WebStandardStreamableHTTPServerTransport();
	await server.connect(transport);
	const response = await transport.handleRequest(request, {
		authInfo: {
			token: context.bearerToken,
			clientId: context.source,
			scopes: ["mcp:full"],
			extra: { mcpContext: context },
		},
	});
	if (tool) {
		const failed = toolFailed(response.clone());
		after(() =>
			failed
				.then((failed) => recordAppCall(caller, { tool, ok: !failed }))
				.catch((error: unknown) =>
					console.error("[chats] a Dev's plugin call was not recorded:", error),
				),
		);
	}
	return response;
}

export const maxDuration = 300;

export { handle as GET, handle as POST, handle as DELETE };
