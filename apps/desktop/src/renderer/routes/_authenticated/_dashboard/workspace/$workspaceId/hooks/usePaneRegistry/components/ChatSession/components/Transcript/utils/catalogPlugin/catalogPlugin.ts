import {
	DEFAULT_MARKETPLACE,
	organizationIdOfMarketplace,
} from "@superset/shared/plugins";
import { mcpAllows } from "@superset/shared/project-config";

const ORGANIZATION_SUFFIX = /-([0-9a-f]{8})$/;

export function catalogPlugin<T extends { name: string; marketplace?: string }>(
	catalog: readonly T[],
	server: string,
	allowlist: readonly string[] | null = null,
): T | undefined {
	const suffix = ORGANIZATION_SUFFIX.exec(server);
	const exact = catalog.filter((plugin) => plugin.name === server);
	const matches =
		exact.length || !suffix
			? exact
			: catalog.filter(
					(plugin) =>
						plugin.name === server.slice(0, -suffix[0].length) &&
						plugin.marketplace &&
						organizationIdOfMarketplace(plugin.marketplace)?.slice(0, 8) ===
							suffix[1],
				);
	const allowed = matches.filter(
		({ name, marketplace = DEFAULT_MARKETPLACE }) =>
			mcpAllows(allowlist, { name, marketplace }),
	);
	const options = allowed.length ? allowed : matches;
	return (
		options.find((plugin) => plugin.marketplace === DEFAULT_MARKETPLACE) ??
		options[0]
	);
}
