import { db, dbWs } from "@superset/db/client";
import { connections } from "@superset/db/schema";
import { and, eq, inArray, ne, type SQL } from "drizzle-orm";
import { releaseGoogleGrant } from "../../router/integration/google/release";
import { forgetUpstreamTools } from "../../router/plugins/proxy";

export async function disconnectGoogleConnections(
	conditions: [SQL, ...(SQL | undefined)[]],
	reason = "user",
) {
	const removed = await dbWs.transaction(async (tx) => {
		const selected = await tx
			.select()
			.from(connections)
			.where(
				and(
					...conditions,
					eq(connections.connector, "google"),
					ne(connections.accessToken, ""),
				),
			)
			.for("update");
		if (!selected.length) return [];
		await tx
			.update(connections)
			.set({
				accessToken: "",
				refreshToken: null,
				tokenExpiresAt: null,
				scopes: null,
				oauthClientId: null,
				config: null,
				state: null,
				disconnectedAt: new Date(),
				disconnectReason: reason,
			})
			.where(
				inArray(
					connections.id,
					selected.map(({ id }) => id),
				),
			);
		return selected;
	});
	for (const connection of removed) forgetUpstreamTools(connection.id);
	for (const connection of removed) await releaseGoogleGrant(connection);
	return removed.map(({ id }) => ({ id }));
}

export async function disconnectConnections(
	conditions: [SQL, ...(SQL | undefined)[]],
	reason: string,
) {
	const removed = await disconnectGoogleConnections(conditions, reason);
	const disconnected = await db
		.update(connections)
		.set({ disconnectedAt: new Date(), disconnectReason: reason })
		.where(and(...conditions, ne(connections.connector, "google")))
		.returning({ id: connections.id });
	for (const connection of disconnected) forgetUpstreamTools(connection.id);
	return [...removed, ...disconnected];
}
