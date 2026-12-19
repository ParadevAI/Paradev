import { describe, expect, it } from "bun:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { OPERATIONS } from "@superset/tools";
import { registerTools } from "./tools/register";

describe("registerTools", () => {
	it("registers every shared operation once, next to the remaining MCP tools", () => {
		const server = new McpServer({ name: "test", version: "0.0.0" });
		expect(() => registerTools(server)).not.toThrow();
		const registered = Object.keys(
			(server as unknown as { _registeredTools: Record<string, unknown> })
				._registeredTools,
		);
		for (const operation of OPERATIONS) {
			expect(registered).toContain(operation.name);
		}
	});
});
