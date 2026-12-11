/** pdev names a server's tools with `-` as `_`, so `google-calendar` is `mcp__google_calendar__*`. */
export function mcpServerPluginKey(name: string): string {
	return name.replaceAll("-", "_");
}
