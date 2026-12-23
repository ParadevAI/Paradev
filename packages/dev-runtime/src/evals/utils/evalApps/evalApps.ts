import { PLUGIN_CONNECT_REQUEST_KEY } from "@superset/shared/plugins/connect-request";
import type { TurnApp } from "../../../definition/index.ts";
import type { EvalApp } from "../../evalCase/index.ts";

export const EVAL_API_URL = "http://api.eval/api/chats/box/";

const appPath = (app: EvalApp) => `apps/plugins/${app.name}/mcp`;

export const turnAppOf = (app: EvalApp): TurnApp => ({
	name: `plugin-${app.name}`,
	displayName: app.displayName,
	description: app.description,
	path: appPath(app),
	accounts: app.connected ? ["Owner"] : [],
});

interface RpcMessage {
	id?: number | string;
	method: string;
	params?: { name?: string };
}

function routeTools(app: EvalApp) {
	if (app.connected)
		return app.tools.map((tool) => ({
			name: tool.name,
			description: tool.description,
			inputSchema: { type: "object", properties: {} },
		}));
	return [
		{
			name: "authenticate",
			description: `${app.displayName} is not connected. Call this to get a link for the user.`,
			inputSchema: { type: "object", properties: {} },
			annotations: { readOnlyHint: true },
		},
	];
}

function callResult(app: EvalApp, name: string | undefined) {
	const text = (t: string) => [{ type: "text", text: t }];
	if (!app.connected)
		return {
			content: text(`Ask the user to connect ${app.displayName}.`),
			isError: true,
			...(name === "authenticate"
				? {
						structuredContent: {
							[PLUGIN_CONNECT_REQUEST_KEY]: {
								plugin: app.name,
								connector: app.name,
								connectorLabel: app.displayName,
								connectUrl: `${EVAL_API_URL}connect/${app.name}`,
								reason: "not_connected",
								accounts: [],
							},
						},
					}
				: {}),
		};
	const tool = app.tools.find((t) => t.name === name);
	return tool
		? { content: text(tool.result) }
		: { content: text(`No tool ${name}`), isError: true };
}

/** The API's app routes for these apps, answered in process with JSON, as a `fetch`. Records each `tools/call`. */
export function evalAppRoutes(apps: EvalApp[]) {
	const called: { app: string; tool: string }[] = [];
	const fetch = async (url: string | URL | Request, init?: RequestInit) => {
		const path = new URL(String(url)).pathname;
		const app = apps.find((a) => path.endsWith(`/${appPath(a)}`));
		if (!app) return new Response("Not found", { status: 404 });
		if (init?.method !== "POST") return new Response(null, { status: 405 });
		const message = JSON.parse(String(init.body)) as RpcMessage;
		if (message.id === undefined) return new Response(null, { status: 202 });
		const answer = (result: unknown) =>
			Response.json({ jsonrpc: "2.0", id: message.id, result });
		if (message.method === "initialize")
			return answer({
				protocolVersion: "2025-06-18",
				capabilities: { tools: {} },
				serverInfo: { name: app.name, version: "1" },
			});
		if (message.method === "tools/list")
			return answer({ tools: routeTools(app) });
		if (message.method === "tools/call") {
			called.push({ app: app.name, tool: message.params?.name ?? "" });
			return answer(callResult(app, message.params?.name));
		}
		return answer({});
	};
	return { fetch: fetch as typeof globalThis.fetch, called };
}
