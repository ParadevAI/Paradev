import {
	agentRoutines,
	agents,
	automations,
	automationTriggers,
} from "@superset/db/schema";
import type { LinearTriggerEvent } from "@superset/shared/automation-triggers";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

const COMMENT_EVENTS: LinearTriggerEvent[] = [
	"comment.created",
	"comment.updated",
];

/**
 * Whether the connection's owner has an enabled automation or routine with a
 * Linear comment trigger that this connection could fire.
 */
export async function listensForLinearComments(
	database: PgDatabase<PgQueryResultHKT, Record<string, unknown>>,
	connection: { id: string; organizationId: string; connectedByUserId: string },
): Promise<boolean> {
	const [trigger] = await database
		.select({ id: automationTriggers.id })
		.from(automationTriggers)
		.innerJoin(automations, eq(automations.id, automationTriggers.automationId))
		.where(
			and(
				eq(automationTriggers.organizationId, connection.organizationId),
				eq(automationTriggers.kind, "linear"),
				eq(automations.enabled, true),
				eq(automations.ownerUserId, connection.connectedByUserId),
				inArray(sql`${automationTriggers.config}->>'event'`, COMMENT_EVENTS),
				or(
					isNull(automationTriggers.connectionId),
					eq(automationTriggers.connectionId, connection.id),
				),
			),
		)
		.limit(1);
	if (trigger) return true;

	const commentEvents = sql.join(
		COMMENT_EVENTS.map((event) => sql`${event}`),
		sql`, `,
	);
	const [routine] = await database
		.select({ id: agentRoutines.id })
		.from(agentRoutines)
		.innerJoin(agents, eq(agents.id, agentRoutines.agentId))
		.where(
			and(
				eq(agentRoutines.organizationId, connection.organizationId),
				eq(agentRoutines.createdByUserId, connection.connectedByUserId),
				eq(agentRoutines.enabled, true),
				isNull(agents.archivedAt),
				isNull(agents.pausedAt),
				sql`exists (
					select 1 from jsonb_array_elements(${agentRoutines.triggers}) as t
					where t->'config'->>'kind' = 'linear'
						and t->'config'->>'event' in (${commentEvents})
				)`,
			),
		)
		.limit(1);
	return Boolean(routine);
}
