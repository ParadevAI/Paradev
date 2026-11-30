import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import SuperJSON from "superjson";
import { z } from "zod";

interface TestContext {
	relayUrl: string;
	organizationId: string;
	bearerToken: string;
}

interface ToolDefinition {
	name: string;
	inputSchema: z.ZodRawShape;
	handler: (input: unknown, ctx: TestContext) => Promise<unknown>;
}

const definitions = new Map<string, ToolDefinition>();
const requests: Array<{
	url: string;
	method: string;
	authorization: string | null;
	body: unknown;
}> = [];
const testServer = {} as McpServer;

const realDefineTool = await import("../../define-tool");
const { defineTool } = realDefineTool;
mock.module("../../define-tool", () => ({
	...realDefineTool,
	defineTool: (server: McpServer, definition: ToolDefinition) => {
		if (server !== testServer) return defineTool(server, definition as never);
		definitions.set(definition.name, definition);
	},
}));

let reply: unknown;
const relay = Bun.serve({
	port: 0,
	async fetch(request) {
		const serialized = (await request.json()) as Parameters<
			typeof SuperJSON.deserialize
		>[0];
		requests.push({
			url: new URL(request.url).pathname,
			method: request.method,
			authorization: request.headers.get("authorization"),
			body: SuperJSON.deserialize(serialized),
		});
		return Response.json({ result: { data: SuperJSON.serialize(reply) } });
	},
});
afterAll(() => relay.stop());

const context = {
	relayUrl: `http://127.0.0.1:${relay.port}`,
	organizationId: "org-1",
	bearerToken: "jwt-1",
};

const upload = await import("./upload");
const remove = await import("./delete");
upload.register(testServer);
remove.register(testServer);

beforeEach(() => {
	requests.length = 0;
});

test("upload sends base64 bytes and metadata to the selected host", async () => {
	const definition = definitions.get("attachments_upload");
	if (!definition) throw new Error("attachments_upload was not registered");
	const input = z.object(definition.inputSchema).parse({
		hostId: "host-1",
		data: "aGVsbG8=",
		mediaType: "text/plain",
		originalFilename: "hello.txt",
	});
	reply = {
		attachmentId: "de62ce5f-3bc1-4616-a407-9ffdac123472",
		originalFilename: "hello.txt",
		mediaType: "text/plain",
		sizeBytes: 5,
	};

	const result = await definition.handler(input, context);

	expect(result).toEqual(reply);
	expect(requests).toEqual([
		{
			url: "/hosts/org-1:host-1/trpc/attachments.upload",
			method: "POST",
			authorization: "Bearer jwt-1",
			body: {
				data: { kind: "base64", data: "aGVsbG8=" },
				mediaType: "text/plain",
				originalFilename: "hello.txt",
			},
		},
	]);
});

test("delete sends the attachment id to its host", async () => {
	const definition = definitions.get("attachments_delete");
	if (!definition) throw new Error("attachments_delete was not registered");
	const attachmentId = "9f1ca3e7-df91-43a1-bfa2-b4f9ac14aeb0";
	const input = z.object(definition.inputSchema).parse({
		hostId: "host-2",
		attachmentId,
	});
	reply = { success: true };

	const result = await definition.handler(input, context);

	expect(result).toEqual(reply);
	expect(requests).toEqual([
		{
			url: "/hosts/org-1:host-2/trpc/attachments.delete",
			method: "POST",
			authorization: "Bearer jwt-1",
			body: { attachmentId },
		},
	]);
});
