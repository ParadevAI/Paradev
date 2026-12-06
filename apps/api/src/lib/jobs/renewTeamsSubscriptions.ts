import { connectorConnections } from "@superset/trpc/connectors";
import { ensureTeamsSubscriptions } from "@superset/trpc/integrations/microsoft-teams";

/**
 * Keeps every Teams connection's Graph subscriptions alive.
 *
 * Run by an hourly schedule (hourly is plenty: subscriptions last two days and
 * renew with twelve hours left). Walks every active connection and lets
 * `ensureTeamsSubscriptions` decide what each needs — nothing, a renewal, or a
 * recreate for one that lapsed while the API was down. A connection whose
 * token can no longer be acquired is marked disconnected on the way.
 */
export async function renewTeamsSubscriptions() {
	const rows = await connectorConnections("microsoft_teams");

	const results = await Promise.allSettled(
		rows.map((connection) => ensureTeamsSubscriptions(connection.id)),
	);

	const failures = results.flatMap((result, index) => {
		const connectionId = rows[index]?.id;
		if (result.status === "rejected") {
			return [{ connectionId, reason: String(result.reason) }];
		}
		const value = result.value;
		if (!value) return [{ connectionId, reason: "no access token" }];
		return Object.entries(value.failures).map(([key, reason]) => ({
			connectionId,
			key,
			reason,
		}));
	});
	if (failures.length > 0) {
		console.error("[microsoft-teams/renew-subscriptions] failures", failures);
	}

	return { connections: rows.length, failed: failures.length };
}
