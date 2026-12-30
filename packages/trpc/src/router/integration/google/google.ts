import { db } from "@superset/db/client";
import { connections, type SelectConnection } from "@superset/db/schema";
import type { TRPCRouterRecord } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import {
	decryptOptional,
	decryptSecret,
	grantSharedWithAnotherConnection,
	userConnections,
} from "../../../lib/connectors";
import { personProcedure } from "../../../trpc";
import { takeBackLostPlugins } from "../../chats/lentPlugins/takeBack";
import { verifyOrgMembership } from "../utils";
import { stopMailboxWatch } from "./gmail";
import { googleConfigOf, summarizeGoogleConnections } from "./state";

export const googleRouter = {
	getConnection: personProcedure
		.input(z.object({ organizationId: z.uuid() }))
		.query(async ({ ctx, input }) => {
			await verifyOrgMembership(ctx.session.user.id, input.organizationId);

			// The caller's own connections: Google is per member, so another
			// member's account is not this person's to see or manage.
			return summarizeGoogleConnections(
				await userConnections(
					input.organizationId,
					"google",
					ctx.session.user.id,
					{ includeDisconnected: true },
				),
			);
		}),

	disconnect: personProcedure
		.input(z.object({ organizationId: z.uuid() }))
		.mutation(async ({ ctx, input }) => {
			await verifyOrgMembership(ctx.session.user.id, input.organizationId);

			const owned = await userConnections(
				input.organizationId,
				"google",
				ctx.session.user.id,
			);
			const leaving = owned.map((connection) => connection.id);
			for (const connection of owned) {
				await releaseGoogleGrant(connection, leaving);
			}

			const result = await db
				.delete(connections)
				.where(
					and(
						eq(connections.organizationId, input.organizationId),
						eq(connections.connector, "google"),
						eq(connections.connectedByUserId, ctx.session.user.id),
					),
				)
				.returning({ id: connections.id });

			if (result.length === 0) {
				return { success: false, error: "No connection found" };
			}
			await takeBackLostPlugins({ userId: ctx.session.user.id });
			return { success: true };
		}),
} satisfies TRPCRouterRecord;

/**
 * A different Google account is a different row under the connector uniqueness, and a member holds one. The old row's
 * channels are then unknown to the push route and expire within a week.
 */
export async function dropOtherGoogleAccounts(kept: {
	connectionId: string;
	organizationId: string;
	userId: string;
}): Promise<void> {
	const { connectionId, organizationId, userId } = kept;
	const dropped = await db
		.delete(connections)
		.where(
			and(
				eq(connections.organizationId, organizationId),
				eq(connections.connector, "google"),
				eq(connections.connectedByUserId, userId),
				ne(connections.id, connectionId),
			),
		)
		.returning({ id: connections.id });
	if (dropped.length > 0) await takeBackLostPlugins({ organizationId, userId });
}

/**
 * Revokes the grant and stops the mailbox watch, unless another connection
 * still uses them.
 */
export async function releaseGoogleGrant(
	connection: SelectConnection,
	alsoLeaving: readonly string[] = [],
): Promise<void> {
	if (await grantSharedWithAnotherConnection(connection, alsoLeaving)) return;
	// Best effort: Google keeps pushing until the watch is stopped or
	// expires, and the push route would only reject pushes for a missing
	// connection. A failure here must not block the disconnect.
	const config = googleConfigOf(connection.state);
	await Promise.allSettled([
		// The grant outlives the row unless it is revoked: without this
		// the refresh token would be gone from our side and the app would
		// still hold read access on Google's.
		revokeGrant(
			(await decryptOptional(connection.refreshToken)) ??
				(await decryptSecret(connection.accessToken)),
		),
		config.gmail?.watchExpiresAt
			? stopMailboxWatch(connection.id)
			: Promise.resolve(),
	]);
}

async function revokeGrant(token: string): Promise<void> {
	await fetch(
		`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`,
		{ method: "POST", signal: AbortSignal.timeout(10_000) },
	);
}
