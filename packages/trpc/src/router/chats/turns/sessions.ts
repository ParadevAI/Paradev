import { db, dbWs } from "@superset/db/client";
import { chatsSessions } from "@superset/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";

/** The Dev's open chat session in a chat, or null; never makes one. A helper's session is not one. */
export async function openRow(agentId: string, groupId: string) {
	const [open] = await db
		.select({
			id: chatsSessions.id,
			generation: chatsSessions.generation,
			handover: chatsSessions.handover,
		})
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsSessions.groupId, groupId),
				isNull(chatsSessions.archivedAt),
				isNull(chatsSessions.parentSessionId),
			),
		);
	return open ?? null;
}

/**
 * The Dev's open session in a chat, made when there is none: the generation
 * after the last archived one. Two turns that make it at once both get the
 * one row the unique index lets in.
 */
export async function openSession(
	agentId: string,
	groupId: string,
): Promise<{ id: string; generation: number; handover: string | null }> {
	const open = await openRow(agentId, groupId);
	if (open) return open;
	const [last] = await db
		.select({ generation: chatsSessions.generation })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsSessions.groupId, groupId),
				isNull(chatsSessions.parentSessionId),
			),
		)
		.orderBy(desc(chatsSessions.generation))
		.limit(1);
	await db
		.insert(chatsSessions)
		.values({
			agentId,
			groupId,
			generation: last ? last.generation + 1 : 0,
		})
		.onConflictDoNothing();
	const made = await openRow(agentId, groupId);
	if (!made) throw new Error("The chat's session was not stored");
	return made;
}

/**
 * Closes a Dev's session in a chat for a fresh one: archives it and opens the
 * next generation with the note it wrote. A session another step already
 * closed stays as it is.
 */
export async function rollOverSession(
	session: { id: string; agentId: string; groupId: string; generation: number },
	handover: string | null,
	now: Date = new Date(),
): Promise<boolean> {
	return dbWs.transaction(async (tx) => {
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
			generation: session.generation + 1,
			handover,
		});
		return true;
	});
}
