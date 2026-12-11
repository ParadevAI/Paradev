import { describe, expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import { toolCallTitle } from "./toolCallTitle";

const call = (overrides: Partial<ToolCall>): ToolCall => ({
	id: "tool-1",
	kind: "tool_call",
	title: "",
	toolKind: "other",
	toolName: "mcp__linear__get_issue",
	status: "completed",
	content: [],
	...overrides,
});

const linear = { name: "linear", tool: "get_issue" };

describe("toolCallTitle", () => {
	test("shows the bare tool for a raw MCP title", () => {
		expect(
			toolCallTitle(
				call({ title: "mcp__linear__get_issue", mcpServer: linear }),
			),
		).toBe("get_issue");
	});

	test("shows the bare tool for the tool (server) title", () => {
		expect(
			toolCallTitle(call({ title: "get_issue (linear)", mcpServer: linear })),
		).toBe("get_issue");
	});

	test("keeps a title the agent wrote", () => {
		expect(
			toolCallTitle(call({ title: "Look up ENG-142", mcpServer: linear })),
		).toBe("Look up ENG-142");
	});

	test("falls back to the tool name without an MCP server", () => {
		expect(toolCallTitle(call({ toolName: "WebFetch" }))).toBe("WebFetch");
	});
});
