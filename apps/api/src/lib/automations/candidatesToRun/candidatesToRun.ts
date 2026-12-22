import {
	automations,
	chatsAgents,
	chatsGroupMembers,
	connections,
} from "@superset/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { hasEarlierCopy } from "../hasEarlierCopy";

type Database = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

interface Candidate {
	automationId: string;
	connectionId: string | null;
}

/**
 * For an event of a person's own account: each Dev automation, and whether it listens for that person. A Dev listens
 * for its owner, a group's Dev for the person who asked for the trigger, while they are in the group.
 */
async function devsListening(
	database: Database,
	automationIds: string[],
	connectionId: string,
): Promise<Map<string, boolean>> {
	const rows = await database
		.select({
			id: automations.id,
			isTheirs: sql<boolean>`coalesce(${connections.connectedByUserId} = coalesce(${chatsAgents.ownerUserId}, ${chatsGroupMembers.userId}), false)`,
		})
		.from(automations)
		.innerJoin(chatsAgents, eq(chatsAgents.id, automations.devAgentId))
		.innerJoin(
			connections,
			and(eq(connections.id, connectionId), eq(connections.ownerKind, "user")),
		)
		.leftJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, automations.devGroupId),
				eq(chatsGroupMembers.userId, automations.ownerUserId),
			),
		)
		.where(inArray(automations.id, automationIds));
	return new Map(rows.map((row) => [row.id, row.isTheirs]));
}

/**
 * The matching triggers that run for this copy of an event. A Dev's trigger runs only on the copy that came to its
 * person's account; any other unpinned trigger runs on the first copy.
 */
export async function candidatesToRun<T extends Candidate>(
	database: Database,
	allowed: T[],
	{
		eventId,
		connectionId,
	}: { eventId: string; connectionId: string | null | undefined },
): Promise<T[]> {
	if (!connectionId || allowed.length === 0) return allowed;
	const devs = await devsListening(
		database,
		allowed.map((candidate) => candidate.automationId),
		connectionId,
	);
	const listening = allowed.filter(
		({ automationId }) => devs.get(automationId) !== false,
	);
	const takesAnyCopy = (candidate: T) =>
		!candidate.connectionId && !devs.has(candidate.automationId);
	return listening.some(takesAnyCopy) &&
		(await hasEarlierCopy(database, eventId))
		? listening.filter((candidate) => !takesAnyCopy(candidate))
		: listening;
}
