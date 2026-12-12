import { automationEvents } from "@superset/db/schema";
import { and, eq, gte, isNotNull, lt, or, sql } from "drizzle-orm";
import {
	alias,
	type PgDatabase,
	type PgQueryResultHKT,
} from "drizzle-orm/pg-core";

const SCOPE_KEYS = ["ownerUserId", "automationId", "triggerId"] as const;

/**
 * Whether another connection in the same organization recorded this provider
 * event first, for the same candidate triggers. A provider that fans one event
 * out per connection (Slack, Linear, Notion) records a copy per connection, and
 * a trigger pinned to no connection must run for only one of them. Linear scopes
 * each copy to its connection owner's automations, so only a copy with the same
 * scope counts.
 */
export async function hasEarlierCopy(
	database: PgDatabase<PgQueryResultHKT, Record<string, unknown>>,
	eventId: string,
): Promise<boolean> {
	const self = alias(automationEvents, "self");
	const other = automationEvents;
	const [row] = await database
		.select({ id: other.id })
		.from(self)
		.innerJoin(
			other,
			and(
				eq(other.organizationId, self.organizationId),
				// The copies of one delivery are recorded in one request; the bound keeps this on the (organization, received_at) index.
				gte(other.receivedAt, sql`${self.receivedAt} - interval '1 hour'`),
				or(
					lt(other.receivedAt, self.receivedAt),
					and(eq(other.receivedAt, self.receivedAt), lt(other.id, self.id)),
				),
				eq(other.provider, self.provider),
				eq(other.externalEventId, self.externalEventId),
				isNotNull(other.dispatchInput),
				...SCOPE_KEYS.map(
					(key) =>
						sql`${other.dispatchInput}->>${key} is not distinct from ${self.dispatchInput}->>${key}`,
				),
			),
		)
		.where(eq(self.id, eventId))
		.limit(1);
	return row !== undefined;
}
