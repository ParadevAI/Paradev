interface ListedPlugin {
	connections: readonly unknown[];
	/** Missing from an API older than this field. */
	connectorConnected?: boolean;
}

export function hasConnectorAccount(plugin: ListedPlugin): boolean {
	return plugin.connectorConnected ?? plugin.connections.length > 0;
}
