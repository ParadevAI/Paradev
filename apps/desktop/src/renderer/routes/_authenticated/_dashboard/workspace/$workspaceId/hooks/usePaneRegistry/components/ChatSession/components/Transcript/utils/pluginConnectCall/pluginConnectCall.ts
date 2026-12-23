import type { ToolCall } from "@superset/chat/protocol";
import {
	type PluginConnectRequest,
	readPluginConnectRequest,
} from "@superset/shared/plugins/connect-request";

const CLAUDE_MCP_TOOL = /^mcp__(.+?)__(.+)$/;
const PARADEV_SERVERS: ReadonlySet<string> = new Set(["paradev", "superset"]);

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

function jsonText(item: ToolCall): unknown {
	const [content, ...rest] = item.content;
	if (rest.length > 0 || content?.type !== "text") return null;
	try {
		return JSON.parse(content.text);
	} catch {
		return null;
	}
}

export function pluginConnectCall(item: ToolCall): PluginConnectCall | null {
	if (item.status === "running") return null;
	const tool = mcpTool(item);
	const raw = item.rawOutput as { structuredContent?: unknown } | undefined;
	if (
		tool &&
		PARADEV_SERVERS.has(tool.server) &&
		tool.tool === "plugins_request_connection"
	) {
		const request =
			readPluginConnectRequest(raw?.structuredContent) ??
			readPluginConnectRequest(raw) ??
			readPluginConnectRequest(jsonText(item));
		return request ? { server: request.plugin, request } : null;
	}
	if (tool?.tool !== "authenticate") return null;
	return {
		server: tool.server,
		request:
			readPluginConnectRequest(raw?.structuredContent) ??
			readPluginConnectRequest(raw),
	};
}
