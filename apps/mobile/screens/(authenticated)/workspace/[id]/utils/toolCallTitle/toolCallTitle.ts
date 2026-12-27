import type { ToolCall } from "@superset/chat/protocol";

export function isRawMcpTitle(item: ToolCall): boolean {
	const server = item.mcpServer;
	if (!server) return false;
	return (
		!item.title ||
		item.title.startsWith("mcp__") ||
		item.title === `${server.tool} (${server.name})`
	);
}

export function toolCallTitle(item: ToolCall): string {
	if (item.mcpServer && isRawMcpTitle(item)) return item.mcpServer.tool;
	return item.title || item.toolName;
}
