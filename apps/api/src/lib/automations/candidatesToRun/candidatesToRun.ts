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
	/** The person the trigger acts as. */
	ownerUserId?: string | null;
}

/**
 * For an event of a person's own account: each Dev automation, and whether it listens for that person. A Dev listens
 * for its owner, a group's Dev for the person who asked for the trigger, while they are in the group, and on an account
 * a member lends it, which its trigger names.
 */
async function devsListening(
	database: Database,
	candidates: Candidate[],
	connectionId: string,
): Promise<Map<Candidate, boolean>> {
	const rows = await database
		.select({
			id: automations.id,
			connectedBy: connections.connectedByUserId,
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
		.where(
			inArray(
				automations.id,
				candidates.map(({ automationId }) => automationId),
			),
		);
	const byAutomation = new Map(rows.map((row) => [row.id, row]));
	return new Map(
		candidates.flatMap((candidate) => {
			const dev = byAutomation.get(candidate.automationId);
			if (!dev) return [];
			const isLent =
				candidate.connectionId === connectionId &&
				!!candidate.ownerUserId &&
				candidate.ownerUserId === dev.connectedBy;
			return [[candidate, dev.isTheirs || isLent] as const];
		}),
	);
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
	const devs = await devsListening(database, allowed, connectionId);
	const listening = allowed.filter(
		(candidate) => devs.get(candidate) !== false,
	);
	const takesAnyCopy = (candidate: T) =>
		!candidate.connectionId && !devs.has(candidate);
	return listening.some(takesAnyCopy) &&
		(await hasEarlierCopy(database, eventId))
		? listening.filter((candidate) => !takesAnyCopy(candidate))
		: listening;
}
