import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";

export interface ConnectionStatus {
	id: string;
	needsReauth: boolean;
	ownerKind: string;
	externalUserLabel?: string | null;
}

export function ownConnections<T extends ConnectionStatus>(
	connections: readonly T[],
): T[] {
	return connections.filter((connection) => connection.ownerKind !== "org");
}

export function requestSatisfied(
	request: PluginConnectRequest,
	connections: readonly ConnectionStatus[],
): boolean {
	const healthy = ownConnections(connections).filter(
		(connection) => !connection.needsReauth,
	);
	const named = request.accounts.flatMap((account) =>
		account.connectionId ? [account.connectionId] : [],
	);
	if (named.length === 0) return healthy.length > 0;
	return healthy.some((connection) => named.includes(connection.id));
}
