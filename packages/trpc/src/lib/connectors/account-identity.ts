import { connections } from "@superset/db/schema";
import {
	type ConnectorMethod,
	getConnector,
} from "@superset/shared/connectors";
import { eq } from "drizzle-orm";
import type { ConnectorTx } from "./trigger-pins";

/** RFC 6749 `token_type` names the kind of token, so it cannot tell two accounts apart. */
export function identifiesAccount(
	method: ConnectorMethod | undefined,
): boolean {
	const probe = method?.identity;
	return (
		!probe ||
		"url" in probe ||
		"mcp" in probe ||
		probe.account.id !== "$.token_type"
	);
}

/**
 * Locks the connection row that a reconnect's upsert also locks. For a
 * connector that cannot tell accounts apart, a changed access token can be a
 * reconnect of another account, so a grant resolved before it must not be saved.
 */
export async function connectionStillHolds(
	tx: ConnectorTx,
	connectionId: string,
	storedAccessToken: string,
): Promise<boolean> {
	const [row] = await tx
		.select({
			connector: connections.connector,
			authMethod: connections.authMethod,
			accessToken: connections.accessToken,
		})
		.from(connections)
		.where(eq(connections.id, connectionId))
		.for("update");
	if (!row) return false;
	const method = getConnector(row.connector)?.methods.find(
		(entry) => entry.type === row.authMethod,
	);
	return identifiesAccount(method) || row.accessToken === storedAccessToken;
}
