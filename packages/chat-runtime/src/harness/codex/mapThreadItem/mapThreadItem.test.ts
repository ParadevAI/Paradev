import { expect, test } from "bun:test";
import { mapThreadItem } from "./mapThreadItem";

test("Codex exposes readable MCP failures without losing structured output", () => {
	const result = {
		isError: true,
		content: [{ type: "text", text: "Missing access" }],
		structuredContent: { requestId: "login" },
	};
	expect(
		mapThreadItem(
			{
				type: "mcpToolCall",
				id: "call",
				server: "calendar",
				tool: "list_events",
				status: "completed",
				result,
			},
			{ cwd: "/repo", startedAtMs: 2 },
		),
	).toMatchObject({
		mcpServer: { name: "calendar", tool: "list_events" },
		status: "failed",
		content: [
			...result.content,
			{ type: "text", text: expect.stringContaining("login") },
		],
		rawOutput: result,
	});
});
