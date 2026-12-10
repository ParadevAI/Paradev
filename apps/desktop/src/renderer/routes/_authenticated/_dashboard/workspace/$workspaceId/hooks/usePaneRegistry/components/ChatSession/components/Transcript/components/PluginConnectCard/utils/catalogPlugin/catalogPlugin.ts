const ORGANIZATION_SUFFIX = /-[0-9a-f]{8}$/;

export function catalogPlugin<T extends { name: string }>(
	catalog: readonly T[],
	server: string,
): T | undefined {
	return (
		catalog.find((plugin) => plugin.name === server) ??
		catalog.find(
			(plugin) => plugin.name === server.replace(ORGANIZATION_SUFFIX, ""),
		)
	);
}
