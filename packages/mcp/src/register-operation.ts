import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type AnyOperation, ToolError } from "@superset/tools";
import { defineTool } from "./define-tool";
import { createToolContext } from "./tool-context";

export function registerOperation(
	server: McpServer,
	operation: AnyOperation,
	_meta?: Record<string, unknown>,
): void {
	defineTool(server, {
		name: operation.name,
		title: operation.title,
		description: operation.description,
		annotations: operation.annotations,
		...(_meta ? { _meta } : {}),
		inputSchema: operation.input,
		handler: async (input, ctx, signal) => {
			try {
				return await operation.run(input, createToolContext(ctx, signal));
			} catch (error) {
				if (error instanceof ToolError && error.hint) {
					throw new Error(`${error.message}. ${error.hint}`);
				}
				throw error;
			}
		},
	});
}
