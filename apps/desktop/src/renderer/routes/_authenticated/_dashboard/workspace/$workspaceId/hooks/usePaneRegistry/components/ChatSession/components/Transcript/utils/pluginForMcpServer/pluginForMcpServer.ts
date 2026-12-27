import type { ToolCall } from "@superset/chat/protocol";
import { firstPartyManifest } from "@superset/shared/plugins";
import { catalogPlugin } from "../catalogPlugin";

const PDEV_HARNESS = "pdev-acp";

/** pdev names a server's tools with `-` as `_`, so `google-calendar` is `mcp__google_calendar__*`. */
export function pluginForMcpServer<T extends { name: string }>(
	plugins: readonly T[],
	server: string,
	harness: string | undefined,
): T | undefined {
	const match = catalogPlugin(plugins, server);
	if (match || harness !== PDEV_HARNESS) return match;
	return plugins.find((plugin) => plugin.name.replaceAll("-", "_") === server);
}

export function pluginForTool(
	plugins: readonly { name: string }[],
	server: NonNullable<ToolCall["mcpServer"]>,
	harness: string | undefined,
): { name: string; tool: string } | undefined {
	if (server.name === "codex_apps") {
		const match = /^([\w-]+)\.([\w-]+(?:\.[\w-]+)*)$/.exec(server.tool);
		if (!match?.[1] || !match[2]) return;
		const app = match[1];
		const slug = app.replaceAll("_", "-");
		const plugin =
			plugins.find((p) => p.name === app) ??
			plugins.find((p) => p.name === slug) ??
			firstPartyManifest(slug);
		return plugin ? { name: plugin.name, tool: match[2] } : undefined;
	}
	const plugin = pluginForMcpServer(plugins, server.name, harness);
	return plugin && { name: plugin.name, tool: server.tool };
}
