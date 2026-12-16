import { afterAll, beforeAll, expect, test } from "bun:test";
import { McpClient } from "@earendil-works/pi-mcp";
import type { TurnApp } from "../../definition/index.ts";
import { turnAppServers } from "./turnAppServers.ts";

const LINEAR: TurnApp = {
	name: "plugin-linear",
	displayName: "Linear",
	description: "your owner's Linear",
	path: "apps/plugins/linear/mcp",
	accounts: ["Owner"],
};

const seen: { method: string; turn: string | null; chat: string | null }[] = [];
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

function appServers(opts: { now?: () => number; tokens: string[] }) {
	let asked = 0;
	return turnAppServers({
		apps: [LINEAR],
		apiUrl: `http://127.0.0.1:${api.port}/api/chats/box/`,
		chatId: "chat-1",
		turnToken: async () => ({
			token: opts.tokens[asked++] ?? "none",
			expiresAt: 5 * 60_000,
		}),
		renewBeforeMs: 60_000,
		now: opts.now,
	});
}

async function connect(opts: { now?: () => number; tokens: string[] }) {
	const { servers, createTransport } = appServers(opts);
	const [server] = servers;
	if (!server) throw new Error("no server");
	const client = new McpClient({ name: "test", version: "1" });
	await client.connect(createTransport(server, "/", undefined));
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
	expect(seen.at(-1)).toEqual({
		method: "tools/call",
		turn: "turn-2",
		chat: "chat-1",
	});
});
