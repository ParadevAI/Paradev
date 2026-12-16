import { db } from "@superset/db/client";
import { chatsSessions } from "@superset/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";

/** The Dev's open session in a chat, or null; never makes one. */
export async function openRow(agentId: string, groupId: string) {
	const [open] = await db
		.select({ id: chatsSessions.id, generation: chatsSessions.generation })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsSessions.groupId, groupId),
				isNull(chatsSessions.archivedAt),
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
): Promise<{ id: string; generation: number }> {
	const open = await openRow(agentId, groupId);
	if (open) return open;
	const [last] = await db
		.select({ generation: chatsSessions.generation })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsSessions.groupId, groupId),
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
