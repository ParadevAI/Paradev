import { db } from "@superset/db/client";
import {
	connections,
	type GoogleConfig,
	type SelectConnection,
} from "@superset/db/schema";
import { and, eq, sql } from "drizzle-orm";
import {
	type ConnectionLookupOptions,
	connectionById,
	userConnection,
} from "../../../lib/connectors";
import { GMAIL_READ_SCOPES } from "./constants";

/**
 * The per-connection sync state lives in `connections.state`, plaintext beside
 * the encrypted `config`. Writes are a jsonb merge in SQL rather than a
 * read-modify-write in JavaScript, so a concurrent write cannot undo another.
 */

export function googleConfigOf(state: unknown): GoogleConfig {
	if (state && typeof state === "object" && "provider" in state) {
		const candidate = state as { provider?: string };
		if (candidate.provider === "google") return state as GoogleConfig;
	}
	return { provider: "google" };
}

/**
 * One member's active Google connection in an org, or null. Per user, not per
 * org: a mailbox is personal, and each member connects their own.
 */
export async function findGoogleConnection(
	organizationId: string,
	userId: string,
	options: ConnectionLookupOptions = {},
): Promise<SelectConnection | null> {
	return userConnection(organizationId, "google", userId, options);
}

/** A member can connect more than one Google account; a live one wins. */
export function summarizeGoogleConnections(rows: SelectConnection[]) {
	const live = rows.filter((row) => row.disconnectedAt === null);
	const connection = live[0] ?? rows[0];
	if (!connection) return null;
	return {
		id: connection.id,
		email: connection.externalAccountId,
		emails: live.map((row) => row.externalAccountId),
		connectedByUserId: connection.connectedByUserId,
		connectedAt: connection.createdAt,
		needsReconnect: connection.disconnectedAt !== null,
	};
}

export async function findGoogleConnectionById(
	connectionId: string,
): Promise<SelectConnection | null> {
	return connectionById(connectionId, {
		connector: "google",
		includeDisconnected: true,
	});
}

export async function patchGmailState(
	connectionId: string,
	patch: NonNullable<GoogleConfig["gmail"]>,
): Promise<void> {
	const json = JSON.stringify(patch);
	await db
		.update(connections)
		.set({
			state: sql`jsonb_set(
				coalesce(${connections.state}, '{}'::jsonb) || '{"provider":"google"}'::jsonb,
				'{gmail}',
				coalesce(${connections.state} -> 'gmail', '{}'::jsonb) || ${json}::jsonb
			)`,
		})
		.where(eq(connections.id, connectionId));
}

/** Syncs of one mailbox can overlap; the slower one must not move it back. */
export async function advanceGmailHistoryId(
	connectionId: string,
	historyId: string,
): Promise<void> {
	const json = JSON.stringify({ historyId });
	await db
		.update(connections)
		.set({
			state: sql`jsonb_set(
				coalesce(${connections.state}, '{}'::jsonb) || '{"provider":"google"}'::jsonb,
				'{gmail}',
				coalesce(${connections.state} -> 'gmail', '{}'::jsonb) || ${json}::jsonb
			)`,
		})
		.where(
			and(
				eq(connections.id, connectionId),
				sql`coalesce((${connections.state} #>> '{gmail,historyId}')::numeric, 0) < ${historyId}::numeric`,
			),
		);
}

/** Rows migrated from the legacy table carry no scopes; that flow required Gmail. */
export function canReadGmail(scopes: string[] | null): boolean {
	if (!scopes) return true;
	return GMAIL_READ_SCOPES.some((scope) => scopes.includes(scope));
}
