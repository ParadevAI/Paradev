import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";

interface ConnectionStatus {
	id: string;
	needsReauth: boolean;
}

export function requestSatisfied(
	request: PluginConnectRequest,
	connections: readonly ConnectionStatus[],
): boolean {
	const healthy = connections.filter((connection) => !connection.needsReauth);
	const named = request.accounts.flatMap((account) =>
		account.connectionId ? [account.connectionId] : [],
	);
	if (named.length === 0) return healthy.length > 0;
	return named.every((id) =>
		healthy.some((connection) => connection.id === id),
	);
}
