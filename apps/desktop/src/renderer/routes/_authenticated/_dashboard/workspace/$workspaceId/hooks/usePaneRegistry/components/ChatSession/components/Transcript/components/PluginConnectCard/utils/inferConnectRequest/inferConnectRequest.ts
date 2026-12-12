import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { type ConnectionStatus, ownConnections } from "../requestSatisfied";

export function inferConnectRequest({
	plugin,
	connector,
	connectorLabel,
	connections,
}: {
	plugin: string;
	connector: string;
	connectorLabel: string;
	connections: readonly ConnectionStatus[];
}): PluginConnectRequest {
	const own = ownConnections(connections);
	const expired = own.filter((connection) => connection.needsReauth);
	const allExpired = expired.length > 0 && expired.length === own.length;
	return {
		plugin,
		connector,
		connectorLabel,
		connectUrl: null,
		reason: allExpired ? "expired" : "not_connected",
		accounts: allExpired
			? expired.map((connection) => ({
					connectionId: connection.id,
					label: connection.externalUserLabel ?? connectorLabel,
					connectUrl: null,
				}))
			: [],
	};
}
