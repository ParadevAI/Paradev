const PDEV_HARNESS = "pdev-acp";

/** pdev names a server's tools with `-` as `_`, so `google-calendar` is `mcp__google_calendar__*`. */
export function pluginForMcpServer<T extends { name: string }>(
	plugins: readonly T[],
	server: string,
	harness: string | undefined,
): T | undefined {
	const exact = plugins.find((plugin) => plugin.name === server);
	if (exact || harness !== PDEV_HARNESS) return exact;
	return plugins.find((plugin) => plugin.name.replaceAll("-", "_") === server);
}
