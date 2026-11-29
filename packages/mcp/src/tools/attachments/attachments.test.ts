import { beforeEach, expect, mock, test } from "bun:test";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

interface ToolDefinition {
	name: string;
	inputSchema: z.ZodRawShape;
	handler: (input: unknown, ctx: typeof context) => Promise<unknown>;
}

const definitions = new Map<string, ToolDefinition>();
const requests: Array<{
	options: Record<string, string>;
	procedure: string;
	method: string;
	input: unknown;
}> = [];
const context = {
	relayUrl: "https://relay.example.com",
	organizationId: "org-1",
	bearerToken: "jwt-1",
};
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

const realHostServiceClient = await import("../../host-service-client");
mock.module("../../host-service-client", () => ({
	...realHostServiceClient,
	hostServiceCall: async (
		options: Record<string, string>,
		procedure: string,
		method: string,
		input: unknown,
	) => {
		requests.push({ options, procedure, method, input });
		return { success: true };
	},
}));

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

	await definition.handler(input, context);

	expect(requests).toEqual([
		{
			options: {
				relayUrl: context.relayUrl,
				organizationId: context.organizationId,
				hostId: "host-1",
				jwt: context.bearerToken,
			},
			procedure: "attachments.upload",
			method: "mutation",
			input: {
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

	await definition.handler(input, context);

	expect(requests).toEqual([
		{
			options: {
				relayUrl: context.relayUrl,
				organizationId: context.organizationId,
				hostId: "host-2",
				jwt: context.bearerToken,
			},
			procedure: "attachments.delete",
			method: "mutation",
			input: { attachmentId },
		},
	]);
});
