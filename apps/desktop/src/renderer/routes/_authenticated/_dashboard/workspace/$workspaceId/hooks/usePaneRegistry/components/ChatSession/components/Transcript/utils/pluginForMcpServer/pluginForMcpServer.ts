import type { ToolCall } from "@superset/chat/protocol";
import { firstPartyManifest } from "@superset/shared/plugins";
import { catalogPlugin } from "../catalogPlugin";

const PDEV_HARNESS = "pdev-acp";

/** pdev names a server's tools with `-` as `_`, so `google-calendar` is `mcp__google_calendar__*`. */
export function pluginForMcpServer<
	T extends { name: string; marketplace?: string },
>(
	plugins: readonly T[],
	server: string,
	harness: string | undefined,
	allowlist: readonly string[] | null = null,
): T | undefined {
	const match = catalogPlugin(plugins, server, allowlist);
	if (match || harness !== PDEV_HARNESS) return match;
	return catalogPlugin(plugins, server.replaceAll("_", "-"), allowlist);
}

export function codexAppTool(server: NonNullable<ToolCall["mcpServer"]>) {
	if (server.name !== "codex_apps") return;
	const match = /^([\w-]+)\.([\w-]+(?:\.[\w-]+)*)$/.exec(server.tool);
	if (!match?.[1] || !match[2]) return;
	return { app: match[1], tool: match[2] };
}

export function pluginForTool(
	plugins: readonly { name: string }[],
	server: NonNullable<ToolCall["mcpServer"]>,
	harness: string | undefined,
): { name: string; tool: string } | undefined {
	if (server.name === "codex_apps") {
		const parsed = codexAppTool(server);
		if (!parsed) return;
		const { app, tool } = parsed;
		const slug = app.replaceAll("_", "-");
		const plugin =
			plugins.find((p) => p.name === app) ??
			plugins.find((p) => p.name === slug) ??
			firstPartyManifest(slug);
		return plugin ? { name: plugin.name, tool } : undefined;
	}
	const plugin = pluginForMcpServer(plugins, server.name, harness);
	return plugin && { name: plugin.name, tool: server.tool };
}
