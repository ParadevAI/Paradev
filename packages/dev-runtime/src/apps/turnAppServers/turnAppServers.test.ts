import { afterAll, beforeAll, expect, test } from "bun:test";
import type { McpTransportFactory } from "@earendil-works/pi-coding-agent";
import { McpClient, StreamableHttpTransport } from "@earendil-works/pi-mcp";
import type { TurnApp } from "../../definition/index.ts";
import { type ToolCallIds, toolCallIds } from "../toolCallIds/index.ts";
import { turnAppServers } from "./turnAppServers.ts";

const LINEAR: TurnApp = {
	name: "plugin-linear",
	displayName: "Linear",
	description: "your owner's Linear",
	path: "apps/plugins/linear/mcp",
	accounts: ["Owner"],
};

const seen: {
	method: string;
	turn: string | null;
	chat: string | null;
	toolCall: string | null;
}[] = [];
let api: ReturnType<typeof Bun.serve>;

beforeAll(() => {
	api = Bun.serve({
		port: 0,
		async fetch(req) {
			if (req.method !== "POST") return new Response(null, { status: 405 });
			const message = (await req.json()) as { id?: number; method: string };
			seen.push({
				method: message.method,
				turn: req.headers.get("x-dev-turn"),
				chat: req.headers.get("x-dev-chat"),
				toolCall: req.headers.get("x-dev-tool-call"),
			});
			if (message.id === undefined) return new Response(null, { status: 202 });
			const answer = (result: unknown) =>
				Response.json({ jsonrpc: "2.0", id: message.id, result });
			if (message.method === "initialize") {
				return answer({
					protocolVersion: "2025-06-18",
					capabilities: { tools: {} },
					serverInfo: { name: "apps", version: "1" },
				});
			}
			if (message.method === "tools/list") {
				return answer({
					tools: [
						{
							name: "list_issues",
							inputSchema: { type: "object", properties: {} },
						},
					],
				});
			}
			if (message.method === "tools/call") {
				return answer({ content: [{ type: "text", text: "done" }] });
			}
			return answer({});
		},
	});
});

afterAll(() => {
	api.stop(true);
});

interface Options {
	now?: () => number;
	tokens: string[];
	calls?: ToolCallIds;
}

function appServers(opts: Options) {
	let asked = 0;
	return turnAppServers({
		apps: [LINEAR],
		transport: StreamableHttpTransport,
		apiUrl: `http://127.0.0.1:${api.port}/api/chats/box/`,
		chatId: "chat-1",
		turnToken: async () => ({
			token: opts.tokens[asked++] ?? "none",
			expiresAt: 5 * 60_000,
		}),
		renewBeforeMs: 60_000,
		now: opts.now,
		calls: opts.calls,
	});
}

async function connect(opts: Options) {
	const { servers, createTransport } = appServers(opts);
	const [server] = servers;
	if (!server) throw new Error("no server");
	const client = new McpClient({ name: "test", version: "1" });
	await client.connect(createTransport(server));
	return client;
}

test("each app is a deferred server at the API's route that names the chat", () => {
	expect(appServers({ tokens: [] }).servers).toEqual([
		{
			name: "plugin-linear",
			config: {
				url: `http://127.0.0.1:${api.port}/api/chats/box/apps/plugins/linear/mcp`,
				exposure: "deferred",
				description: "your owner's Linear",
				headers: { "x-dev-chat": "chat-1" },
			},
			source: "dev-runtime/apps",
			scope: "extension",
		},
	]);
});

test("listing tools through the client sends the turn token and the chat", async () => {
	seen.length = 0;
	const client = await connect({ now: () => 0, tokens: ["turn-1"] });
	expect((await client.listTools()).map((tool) => tool.name)).toEqual([
		"list_issues",
	]);
	await client.close();
	expect(seen.map((request) => request.method)).toEqual([
		"initialize",
		"notifications/initialized",
		"tools/list",
	]);
	for (const request of seen) {
		expect(request).toMatchObject({ turn: "turn-1", chat: "chat-1" });
	}
});

test("a token near its end is renewed before the next call", async () => {
	seen.length = 0;
	let clock = 0;
	const client = await connect({
		now: () => clock,
		tokens: ["turn-1", "turn-2"],
	});
	clock = 4.5 * 60_000;
	await client.callTool("list_issues");
	await client.close();
	expect(seen.at(-1)).toMatchObject({
		method: "tools/call",
		turn: "turn-2",
		chat: "chat-1",
	});
});

test("a tool call sends its tool call id", async () => {
	seen.length = 0;
	const calls = toolCallIds();
	const client = await connect({ now: () => 0, tokens: ["turn-1"], calls });
	calls.called({
		toolCallId: "call-7",
		toolName: "mcp__plugin_linear__list_issues",
		input: { team: "core" },
	});
	await client.callTool("list_issues", { team: "core" });
	await client.close();
	expect(seen.at(-1)).toMatchObject({
		method: "tools/call",
		toolCall: "call-7",
	});
	expect(seen.filter((request) => request.method !== "tools/call")).toSatisfy(
		(requests) => requests.every((r) => r.toolCall === null),
	);
});

test("a request is sent without pi's stored sign-in, which needs a writable home", async () => {
	seen.length = 0;
	const { servers, createTransport } = appServers({
		now: () => 0,
		tokens: ["turn-1"],
	});
	const [server] = servers;
	if (!server) throw new Error("no server");
	const readOnlyHome = {
		token: async () => {
			throw new Error("EROFS: read-only file system, mkdir '/home/user/.pi'");
		},
	};
	const openTransport: McpTransportFactory = createTransport;
	const client = new McpClient({ name: "test", version: "1" });
	await client.connect(openTransport(server, "/", readOnlyHome));
	expect((await client.listTools()).map((tool) => tool.name)).toEqual([
		"list_issues",
	]);
	await client.close();
	expect(seen[0]).toMatchObject({ method: "initialize", turn: "turn-1" });
});
