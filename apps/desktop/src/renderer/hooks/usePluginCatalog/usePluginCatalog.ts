import type {
	PluginCatalogEntry,
	PluginCategory,
} from "@superset/shared/plugins";
import type { RouterOutputs } from "@superset/trpc";
import { useMemo } from "react";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { hasConnectorAccount } from "./utils/hasConnectorAccount";
import { isUpdateAvailable, localVersionKey } from "./utils/isUpdateAvailable";

type CatalogRow = RouterOutputs["plugins"]["list"][number];

export type PluginSkill = CatalogRow["skills"][number];

export interface CatalogPlugin extends Omit<PluginCatalogEntry, "auth"> {
	connector: string | null;
	marketplace: string;
	installed: boolean;
	managed: boolean;
	latestVersion: string | null;
	updateAvailable: boolean;
	accounts: string[];
	connections: CatalogRow["connections"];
	/** An account for its connector exists, though another plugin may list it. */
	connectorConnected: boolean;
	pluginSkills: PluginSkill[];
	homepage: string | null;
	author: string | null;
	license: string | null;
	/** Artwork the plugin ships in its own tree: read from the installed copy, else served by the API. */
	iconUrl: string | null;
}

function toCatalogPlugin(
	plugin: CatalogRow,
	localVersions: ReadonlyMap<string, string> | undefined,
	iconUrls: ReadonlyMap<string, string> | undefined,
): CatalogPlugin {
	return {
		name: plugin.name,
		version: plugin.version,
		description: plugin.description,
		interface: {
			displayName: plugin.displayName,
			category: plugin.category as PluginCategory,
			icon: plugin.icon,
		},
		mcpServers: plugin.mcpUrl
			? { [plugin.name]: { type: "http" as const, url: plugin.mcpUrl } }
			: {},
		connector: plugin.connector,
		skills: plugin.skills.map((skill) => skill.name),
		marketplace: plugin.marketplace,
		installed: plugin.installed && plugin.enabled,
		managed: plugin.managed,
		latestVersion: plugin.latestVersion,
		updateAvailable: isUpdateAvailable(plugin, localVersions),
		accounts: plugin.accounts,
		connections: plugin.connections,
		connectorConnected: hasConnectorAccount(plugin),
		pluginSkills: plugin.skills,
		homepage: plugin.homepage,
		author: plugin.author,
		license: plugin.license,
		iconUrl:
			iconUrls?.get(localVersionKey(plugin.marketplace, plugin.name)) ??
			plugin.iconUrl,
	};
}

/** Changes arrive as realtime nudges; a window focus after this long also refetches, in case one was missed. */
const PLUGIN_CATALOG_STALE_MS = 5 * 60_000;

export const INCLUDE_ORGANIZATION = { includeOrganization: true };

/** Every marketplace's plugins, so a name can appear more than once. */
export function usePluginCatalog() {
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id ?? null;

	const query = cloudTrpc.plugins.list.useQuery(INCLUDE_ORGANIZATION, {
		enabled: Boolean(userId),
		staleTime: PLUGIN_CATALOG_STALE_MS,
		refetchOnWindowFocus: true,
	});

	const organizationVersions =
		electronTrpc.plugins.organizationVersions.useQuery();
	const localVersions = useMemo(
		() =>
			organizationVersions.data
				? new Map(
						organizationVersions.data.map((entry) => [
							localVersionKey(entry.marketplace, entry.name),
							entry.version,
						]),
					)
				: undefined,
		[organizationVersions.data],
	);

	const installedIcons = electronTrpc.plugins.installedIcons.useQuery();
	const iconUrls = useMemo(
		() =>
			installedIcons.data
				? new Map(
						installedIcons.data.map((entry) => [
							localVersionKey(entry.marketplace, entry.name),
							entry.url,
						]),
					)
				: undefined,
		[installedIcons.data],
	);

	const plugins = useMemo(
		() =>
			(query.data ?? []).map((row) =>
				toCatalogPlugin(row, localVersions, iconUrls),
			),
		[query.data, localVersions, iconUrls],
	);

	return {
		plugins,
		isLoading: query.isLoading,
		error: query.error,
	};
}
