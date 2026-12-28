import type { PluginRef } from "@superset/dev-runtime/skills";
import {
	DEFAULT_MARKETPLACE,
	firstPartyManifest,
} from "@superset/shared/plugins";
import type { SandboxPlugin } from "@superset/shared/sandbox/contract";

export function devPluginRefs(
	names: string[],
	installs: SandboxPlugin[],
): PluginRef[] {
	return names.flatMap((name): PluginRef[] => {
		const named = installs.filter((plugin) => plugin.name === name);
		const install = named.find((plugin) => plugin.enabled) ?? named[0];
		if (install)
			return install.enabled
				? [
						{
							name,
							marketplace: install.marketplace,
							version: install.version,
						},
					]
				: [];
		const manifest = firstPartyManifest(name);
		return manifest
			? [{ name, marketplace: DEFAULT_MARKETPLACE, version: manifest.version }]
			: [];
	});
}
