import { DEFAULT_MARKETPLACE } from "@superset/shared/plugins";

export interface ConnectingPlugin {
	name: string;
	marketplace: string;
}

export function connectorConnectUrl({
	apiUrl,
	slug,
	organizationId,
	method,
	plugin,
}: {
	apiUrl: string;
	slug: string;
	organizationId: string;
	method: string;
	plugin?: ConnectingPlugin;
}): string {
	const url = new URL(`${apiUrl}/api/connectors/${slug}/connect`);
	url.searchParams.set("organizationId", organizationId);
	url.searchParams.set("method", method);
	if (plugin?.marketplace === DEFAULT_MARKETPLACE)
		url.searchParams.set("plugin", plugin.name);
	return url.toString();
}
