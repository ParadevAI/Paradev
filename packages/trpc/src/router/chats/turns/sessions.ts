import { db, dbWs } from "@superset/db/client";
import { chatsSessions } from "@superset/db/schema";
import { and, desc, eq, isNull, type SQL } from "drizzle-orm";
import { endHelpersOf } from "./cleanup";
import type { TurnDeps } from "./engine";
import { dropEndedHelpers } from "./tidy";

/** The chat's own session, or a trigger's own session in it; never a helper's. */
export const sessionOf = (
	agentId: string,
	groupId: string,
	triggerId: string | null,
): SQL =>
	triggerId
		? (and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsSessions.groupId, groupId),
				eq(chatsSessions.triggerId, triggerId),
			) as SQL)
		: (and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsSessions.groupId, groupId),
				isNull(chatsSessions.triggerId),
				isNull(chatsSessions.parentSessionId),
			) as SQL);

/** The Dev's open session in a chat (or the trigger's), or null; never makes one. */
export async function openRow(
	agentId: string,
	groupId: string,
	triggerId: string | null = null,
) {
	const [open] = await db
		.select({
			id: chatsSessions.id,
			generation: chatsSessions.generation,
			handover: chatsSessions.handover,
		})
		.from(chatsSessions)
		.where(
			and(
				sessionOf(agentId, groupId, triggerId),
				isNull(chatsSessions.archivedAt),
			),
		);
	return open ?? null;
}

/**
 * The Dev's open session in a chat (or the trigger's), made when there is
 * none: the generation after the last archived one. Two turns that make it at
 * once both get the one row the unique index lets in.
 */
export async function openSession(
	agentId: string,
	groupId: string,
	triggerId: string | null = null,
): Promise<{ id: string; generation: number; handover: string | null }> {
	const open = await openRow(agentId, groupId, triggerId);
	if (open) return open;
	const [last] = await db
		.select({ generation: chatsSessions.generation })
		.from(chatsSessions)
		.where(sessionOf(agentId, groupId, triggerId))
		.orderBy(desc(chatsSessions.generation))
		.limit(1);
	await db
		.insert(chatsSessions)
		.values({
			agentId,
			groupId,
			triggerId,
			generation: last ? last.generation + 1 : 0,
		})
		.onConflictDoNothing();
	const made = await openRow(agentId, groupId, triggerId);
	if (!made) throw new Error("The chat's session was not stored");
	return made;
}

/**
 * Closes a Dev's session in a chat for a fresh one: archives it and opens the
 * next generation with the note it wrote. A session another step already
 * closed stays as it is. A trigger's closed session ends the helpers it
 * started, whose notices nothing would read; a chat's drops those that ended.
 */
export async function rollOverSession(
	session: {
		id: string;
		agentId: string;
		groupId: string;
		triggerId?: string | null;
		generation: number;
	},
	handover: string | null,
	now: Date = new Date(),
	deps: TurnDeps | null = null,
): Promise<boolean> {
	const rolled = await dbWs.transaction(async (tx) => {
		const archived = await tx
			.update(chatsSessions)
			.set({ archivedAt: now })
			.where(
				and(eq(chatsSessions.id, session.id), isNull(chatsSessions.archivedAt)),
			)
			.returning({ id: chatsSessions.id });
		if (archived.length === 0) return false;
		await tx.insert(chatsSessions).values({
			agentId: session.agentId,
			groupId: session.groupId,
			triggerId: session.triggerId ?? null,
			generation: session.generation + 1,
			handover,
		});
		return true;
	});
	if (rolled && session.triggerId) await endHelpersOf(deps, [session.id]);
	else if (rolled && deps)
		await dropEndedHelpers(deps, { parentSessionIds: [session.id] }).catch(
			(error: unknown) =>
				console.error(`[chats] helpers of session ${session.id}:`, error),
		);
	return rolled;
}
