import { connectionById } from "../../../lib/connectors/lookup";
import { enabledPlugins } from "../../plugins/connections";

export async function approvedMarketplace(
	userId: string,
	organizationId: string,
	plugin: string,
	connectionId: string,
): Promise<string | null> {
	const [connection, installs] = await Promise.all([
		connectionById(connectionId, { includeDisconnected: true }),
		enabledPlugins(userId, plugin),
	]);
	if (connection?.connectedByUserId !== userId) return null;
	const [only, ...others] = installs.filter(
		(install) =>
			install.connector === connection.connector &&
			(install.organizationId ?? organizationId) === connection.organizationId,
	);
	return only && !others.length ? only.marketplace : null;
}
