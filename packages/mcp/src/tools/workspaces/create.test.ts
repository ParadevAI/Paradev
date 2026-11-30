import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import SuperJSON from "superjson";
import { z } from "zod";

type Input = {
	projectId?: string;
	hostId?: string;
	name?: string;
	checkout?: "local" | "worktree";
	branch?: string;
	pr?: number;
	baseBranch?: string;
};
let definition: {
	inputSchema: z.ZodRawShape;
	handler: (input: Input, ctx: object) => Promise<unknown>;
};
let request: { procedure: string; input: unknown } | undefined;
const realDefineTool = await import("../../define-tool");
const { defineTool } = realDefineTool;
const testServer = {} as McpServer;
mock.module("../../define-tool", () => ({
	...realDefineTool,
	defineTool: (server: McpServer, value: typeof definition) => {
		if (server !== testServer) return defineTool(server, value as never);
		definition = value;
	},
}));

const relay = Bun.serve({
	port: 0,
	async fetch(incoming) {
		const serialized = (await incoming.json()) as Parameters<
			typeof SuperJSON.deserialize
		>[0];
		request = {
			procedure: new URL(incoming.url).pathname.split("/trpc/")[1] ?? "",
			input: SuperJSON.deserialize(serialized),
		};
		return Response.json({ result: { data: SuperJSON.serialize({}) } });
	},
});
afterAll(() => relay.stop());

const { register } = await import("./create");
register(testServer);
const input: Input = {
	hostId: "host",
	projectId: "9f1ca3e7-df91-43a1-bfa2-b4f9ac14aeb0",
	name: "local",
	checkout: "local",
};
const context = {
	relayUrl: `http://127.0.0.1:${relay.port}`,
	organizationId: "org",
	bearerToken: "jwt",
};
beforeEach(() => {
	request = undefined;
});
test("exposes local checkout and uses a procedure older hosts cannot silently reinterpret", async () => {
	const parsed = z.object(definition.inputSchema).parse(input) as Input;
	await definition.handler(parsed, context);
	expect(request?.procedure).toBe("workspaces.createLocal");
	expect(request?.input).toMatchObject({ checkout: "local" });
});
test("keeps ordinary worktrees on the existing endpoint", async () => {
	await definition.handler(
		{ ...input, checkout: undefined, branch: "feature" },
		context,
	);
	expect(request?.procedure).toBe("workspaces.create");
});
test.each([
	"branch",
	"pr",
	"baseBranch",
] as const)("rejects local plus %s before calling the host", async (field) => {
	await expect(
		definition.handler(
			{ ...input, [field]: field === "pr" ? 12 : "feature" },
			context,
		),
	).rejects.toThrow("cannot be combined");
	expect(request).toBeUndefined();
});
test("rejects checkout on sessions", async () => {
	await expect(
		definition.handler({ ...input, projectId: undefined }, context),
	).rejects.toThrow("requires");
	expect(request).toBeUndefined();
});
