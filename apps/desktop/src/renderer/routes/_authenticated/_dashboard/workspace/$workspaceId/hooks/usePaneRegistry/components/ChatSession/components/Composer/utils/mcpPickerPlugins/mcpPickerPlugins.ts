import { mcpServersPerInstall } from "@superset/shared/plugins";
import { mcpPluginEntry } from "@superset/shared/project-config";
import type { CatalogPlugin } from "renderer/hooks/usePluginCatalog";

export interface McpPickerPlugin {
	name: string;
	marketplace: string;
	displayName: string;
	servers: readonly string[];
	urls: readonly string[];
	connector: string | null;
	connected: boolean;
	installed: boolean;
}

const asInstall = (plugin: CatalogPlugin) => ({
	name: plugin.name,
	marketplace: plugin.marketplace,
	tools:
		plugin.connector !== null ||
		Object.keys(plugin.mcpServers ?? {}).length > 0,
});

export function mcpPickerPlugins(
	catalog: readonly CatalogPlugin[],
	installedHere: ReadonlySet<string> = new Set(),
): McpPickerPlugin[] {
	const isInstalled = (plugin: CatalogPlugin) =>
		plugin.installed || installedHere.has(mcpPluginEntry(plugin));
	const installed = catalog.filter(isInstalled);
	return catalog.flatMap((plugin) => {
		const others = installed.filter((other) => other !== plugin);
		const [desired = {}] = mcpServersPerInstall(
			[plugin, ...others].map(asInstall),
		);
		const servers = Object.keys(desired);
		if (!servers.length) return [];
		return [
			{
				name: plugin.name,
				marketplace: plugin.marketplace,
				displayName: plugin.interface.displayName,
				servers,
				urls: Object.values(desired).flatMap((config) =>
					"url" in config ? [config.url] : [],
				),
				connector: plugin.connector,
				connected: plugin.connectorConnected,
				installed: isInstalled(plugin),
			},
		];
	});
}
