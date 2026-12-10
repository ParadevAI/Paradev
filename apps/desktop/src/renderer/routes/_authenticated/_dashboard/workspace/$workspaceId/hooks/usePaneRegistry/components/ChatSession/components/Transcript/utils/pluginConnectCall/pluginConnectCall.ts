import type { ToolCall } from "@superset/chat/protocol";
import {
	type PluginConnectRequest,
	readPluginConnectRequest,
} from "@superset/shared/plugins/connect-request";

const CLAUDE_MCP_TOOL = /^mcp__(.+?)__(.+)$/;

export interface PluginConnectCall {
	server: string;
	request: PluginConnectRequest | null;
}

function mcpTool(item: ToolCall): { server: string; tool: string } | null {
	if (item.mcpServer) {
		return { server: item.mcpServer.name, tool: item.mcpServer.tool };
	}
	const match = CLAUDE_MCP_TOOL.exec(item.toolName ?? "");
	return match?.[1] && match[2] ? { server: match[1], tool: match[2] } : null;
}

export function pluginConnectCall(item: ToolCall): PluginConnectCall | null {
	if (item.status === "running") return null;
	const tool = mcpTool(item);
	if (tool?.tool !== "authenticate") return null;
	const raw = item.rawOutput as { structuredContent?: unknown } | undefined;
	return {
		server: tool.server,
		request:
			readPluginConnectRequest(raw?.structuredContent) ??
			readPluginConnectRequest(raw),
	};
}
