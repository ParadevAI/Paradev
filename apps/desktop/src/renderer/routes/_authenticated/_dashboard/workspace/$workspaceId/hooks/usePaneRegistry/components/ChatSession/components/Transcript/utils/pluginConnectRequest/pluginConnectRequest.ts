import type { ToolCall } from "@superset/chat/protocol";
import {
	type PluginConnectRequest,
	readPluginConnectRequest,
} from "@superset/shared/plugins/connect-request";

const AUTHENTICATE_TEXT =
	/open (https?:\/\/\S+) and authorize (\S+?), then retry/;

function textOf(item: ToolCall): string {
	return item.content
		.map((content) => (content.type === "text" ? content.text : ""))
		.join("\n");
}

export function pluginConnectRequest(
	item: ToolCall,
): PluginConnectRequest | null {
	if (item.status === "running") return null;
	const raw = item.rawOutput as { structuredContent?: unknown } | undefined;
	const structured =
		readPluginConnectRequest(raw?.structuredContent) ??
		readPluginConnectRequest(raw);
	if (structured) return structured;

	const server = item.mcpServer;
	if (server?.tool !== "authenticate") return null;
	const match = AUTHENTICATE_TEXT.exec(textOf(item));
	if (!match?.[1] || !match[2]) return null;
	return {
		plugin: server.name,
		connector: match[2],
		connectorLabel: match[2].charAt(0).toUpperCase() + match[2].slice(1),
		connectUrl: match[1],
		reason: "not_connected",
		accounts: [],
	};
}
