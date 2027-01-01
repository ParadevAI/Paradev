import { useMemo } from "react";
import type { PluginMentionOption } from "renderer/components/PluginMention";
import { usePluginCatalog } from "renderer/hooks/usePluginCatalog";

/** Installed plugins: the ones whose tools an agent can actually reach. */
export function usePluginMentionOptions({
	allMarketplaces = false,
} = {}): PluginMentionOption[] {
	const { plugins } = usePluginCatalog({ allMarketplaces });
	return useMemo(
		() =>
			plugins
				.filter((plugin) => plugin.installed)
				.map((plugin) => ({
					name: plugin.name,
					marketplace: plugin.marketplace,
					displayName: plugin.interface.displayName,
					description: plugin.description,
				})),
		[plugins],
	);
}
