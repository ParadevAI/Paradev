import { db } from "@superset/db/client";
import { pluginInstalls } from "@superset/db/schema";
import {
	DEFAULT_MARKETPLACE,
	firstPartyManifest,
	getPluginByName,
} from "@superset/shared/plugins";
import { and, asc, eq } from "drizzle-orm";
import { installedPlugin } from "../../plugins/connections";
import {
	type PluginManifest,
	pluginNeedsConnection,
	supersetExtension,
	trustedManifest,
} from "../../plugins/manifest";

interface PluginInfo {
	label: string;
	accountless: boolean;
	marketplace: string;
}

function manifestInfo(
	plugin: string,
	manifest: PluginManifest,
	marketplace: string,
): PluginInfo {
	return {
		label: supersetExtension(manifest)?.interface?.displayName ?? plugin,
		accountless: !pluginNeedsConnection(manifest),
		marketplace,
	};
}

export async function installedPluginInfo(
	userId: string,
	plugin: string,
	marketplace?: string,
): Promise<PluginInfo | null> {
	const running = await installedPlugin(userId, plugin, marketplace);
	if (running && !trustedManifest(running.marketplace)) {
		return manifestInfo(plugin, running.manifest, running.marketplace);
	}
	const known = getPluginByName(plugin);
	if (known) {
		const manifest = firstPartyManifest(plugin) as PluginManifest | null;
		return {
			label: known.interface.displayName,
			accountless: manifest !== null && !pluginNeedsConnection(manifest),
			marketplace: DEFAULT_MARKETPLACE,
		};
	}
	const [install] = await db
		.select({
			manifest: pluginInstalls.manifest,
			marketplace: pluginInstalls.marketplace,
		})
		.from(pluginInstalls)
		.where(
			and(
				eq(pluginInstalls.userId, userId),
				eq(pluginInstalls.pluginName, plugin),
			),
		)
		.orderBy(asc(pluginInstalls.marketplace))
		.limit(1);
	return install
		? manifestInfo(
				plugin,
				install.manifest as PluginManifest,
				install.marketplace,
			)
		: null;
}
