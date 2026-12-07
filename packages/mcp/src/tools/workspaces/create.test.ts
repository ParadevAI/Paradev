import { beforeEach, expect, mock, test } from "bun:test";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

type Input = {
	projectId?: string;
	session?: boolean;
	hostId?: string;
	name?: string;
	checkout?: "local" | "worktree";
	branch?: string;
	pr?: number;
	baseBranch?: string;
	agents?: Array<{ agent: string; prompt: string; model?: string }>;
};
let definition: {
	inputSchema: z.ZodRawShape;
	handler: (input: Input, ctx: object) => Promise<unknown>;
};
let request: { procedure: string; input: unknown } | undefined;
let chatSetting: boolean | undefined;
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
const realHostServiceClient = await import("../../host-service-client");
mock.module("../../host-service-client", () => ({
	...realHostServiceClient,
	hostServiceCall: async (
		_ctx: unknown,
		procedure: string,
		_kind: string,
		input: unknown,
	) => {
		request = { procedure, input };
		return {};
	},
}));
const realCaller = await import("../../caller");
mock.module("../../caller", () => ({
	...realCaller,
	createMcpCaller: () => {
		if (chatSetting === undefined) throw new Error("Unexpected cloud request");
		return {
			userSettings: { get: async () => ({ experimentalChat: chatSetting }) },
		};
	},
}));
const { register } = await import("./create");
register(testServer);
const input: Input = {
	hostId: "host",
	projectId: "9f1ca3e7-df91-43a1-bfa2-b4f9ac14aeb0",
	name: "local",
	checkout: "local",
};
beforeEach(() => {
	request = undefined;
	chatSetting = undefined;
});
test("exposes local checkout and uses a procedure older hosts cannot silently reinterpret", async () => {
	const parsed = z.object(definition.inputSchema).parse(input) as Input;
	await definition.handler(parsed, {});
	expect(request?.procedure).toBe("workspaces.createLocal");
	expect(request?.input).toMatchObject({ checkout: "local" });
});
test("keeps ordinary worktrees on the existing endpoint", async () => {
	await definition.handler(
		{ ...input, checkout: undefined, branch: "feature" },
		{},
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
			{},
		),
	).rejects.toThrow("cannot be combined");
	expect(request).toBeUndefined();
});
test("rejects checkout on sessions", async () => {
	await expect(
		definition.handler({ ...input, projectId: undefined, session: true }, {}),
	).rejects.toThrow("requires");
	expect(request).toBeUndefined();
});
test("requires projectId or session on a host before calling it", async () => {
	await expect(
		definition.handler({ hostId: "host", name: "scratch" }, {}),
	).rejects.toThrow("`session: true`");
	expect(request).toBeUndefined();
});
test("creates a session when asked for one", async () => {
	await definition.handler(
		{ hostId: "host", name: "scratch", session: true },
		{},
	);
	expect(request?.procedure).toBe("workspaces.createSession");
});
test("rejects session with projectId", async () => {
	await expect(
		definition.handler({ ...input, checkout: undefined, session: true }, {}),
	).rejects.toThrow("cannot be combined");
	expect(request).toBeUndefined();
});
test("launches a terminal when the chat setting cannot be read", async () => {
	await definition.handler(
		{ ...input, agents: [{ agent: "codex", prompt: "b" }] },
		{},
	);
	expect(request?.input).toMatchObject({ agents: [{ surface: "terminal" }] });
});
test("launches the agents as chats when the chat setting is on", async () => {
	chatSetting = true;
	await definition.handler(
		{ ...input, agents: [{ agent: "claude", prompt: "a", model: "opus" }] },
		{},
	);
	expect(request?.input).toMatchObject({ agents: [{ surface: "chat" }] });
});
