import type { PluginCardRequest } from "../../components/PluginConnectCardView";

export interface ConnectionStatus {
	id: string;
	needsReauth: boolean;
	ownerKind: string;
	externalUserLabel?: string | null;
	/** When the user last signed in; null or absent for a login from before it was kept. */
	grantedAt?: number | null;
}

export function ownConnections<T extends ConnectionStatus>(
	connections: readonly T[],
): T[] {
	return connections.filter((connection) => connection.ownerKind !== "org");
}

export function requestSatisfied(
	request: PluginCardRequest,
	connections: readonly ConnectionStatus[],
): boolean {
	const healthy = ownConnections(connections).filter(
		(connection) => !connection.needsReauth,
	);
	if (request.reason === "missing_permission") {
		const failed = connections.find(({ id }) => id === request.connectionId);
		if (!failed) return healthy.length > 0;
		return (
			!failed.needsReauth && (failed.grantedAt ?? 0) > (request.grantedAt ?? 0)
		);
	}
	const named = request.accounts.flatMap((account) =>
		account.connectionId ? [account.connectionId] : [],
	);
	if (named.length === 0) return healthy.length > 0;
	return healthy.some((connection) => named.includes(connection.id));
}
