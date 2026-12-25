import type { ToolCall } from "@superset/chat/protocol";

const CLAUDE_MCP_TOOL = /^mcp__(.+?)__(.+)$/;

export function mcpToolOf(
	item: ToolCall,
): { server: string; tool: string } | null {
	if (item.mcpServer) {
		return { server: item.mcpServer.name, tool: item.mcpServer.tool };
	}
	const match = CLAUDE_MCP_TOOL.exec(item.toolName ?? "");
	return match?.[1] && match[2] ? { server: match[1], tool: match[2] } : null;
}
