import { db, dbWs } from "@superset/db/client";
import { chatsSessions } from "@superset/db/schema";
import { HANDOVER_KEY, handoverEntry } from "@superset/dev-runtime/sessionLog";
import { and, desc, eq, isNull, type SQL } from "drizzle-orm";
import { inPlace, type Place } from "../threads/place";
import type { TurnDeps } from "./engine";
import { archiveSessionLog, dropEndedHelpers } from "./tidy";

const chatSessionOf = (agentId: string, place: Place): SQL =>
	and(
		eq(chatsSessions.agentId, agentId),
		inPlace(chatsSessions, place),
		eq(chatsSessions.kind, "chat"),
	) as SQL;

/** The Dev's open session in a chat or a thread, or null; never makes one. */
export async function openRow(agentId: string, place: Place) {
	const [open] = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(chatSessionOf(agentId, place), isNull(chatsSessions.archivedAt)),
		);
	return open ?? null;
}

/**
 * The Dev's open session in a chat or a thread, made when there is none, after its last
 * one. Two turns that make it at once both get the one row the unique index
 * lets in.
 */
export async function openSession(
	agentId: string,
	place: Place,
): Promise<{ id: string }> {
	const open = await openRow(agentId, place);
	if (open) return open;
	const [last] = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(chatSessionOf(agentId, place))
		.orderBy(desc(chatsSessions.createdAt))
		.limit(1);
	await db
		.insert(chatsSessions)
		.values({
			agentId,
			groupId: place.groupId,
			threadId: place.threadId,
			kind: "chat",
			previousSessionId: last?.id ?? null,
		})
		.onConflictDoNothing();
	const made = await openRow(agentId, place);
	if (!made) throw new Error("The chat's session was not stored");
	return made;
}

export interface ChatSession extends Place {
	id: string;
	agentId: string;
}

/**
 * Archives a chat session and opens the next one, which names it as the
 * previous one. A session another step already closed stays as it is, and
 * the next session is then null. The new log's first entry is the note, when
 * there is one; it is written first, so the session never opens without it.
 */
async function nextSession(
	deps: TurnDeps,
	session: ChatSession,
	note: string | null,
	now: Date,
): Promise<string | null> {
	const id = crypto.randomUUID();
	const fn = deps.functionTurns;
	if (note && fn)
		await fn.sessionLog(id).append({
			stepKey: HANDOVER_KEY,
			turnId: id,
			transcript: [handoverEntry(note, now)],
		});
	const opened = await dbWs.transaction(async (tx) => {
		const archived = await tx
			.update(chatsSessions)
			.set({ archivedAt: now })
			.where(
				and(eq(chatsSessions.id, session.id), isNull(chatsSessions.archivedAt)),
			)
			.returning({ id: chatsSessions.id });
		if (archived.length === 0) return false;
		await tx.insert(chatsSessions).values({
			id,
			agentId: session.agentId,
			groupId: session.groupId,
			threadId: session.threadId,
			kind: "chat",
			previousSessionId: session.id,
		});
		return true;
	});
	if (!opened && note && fn)
		await fn
			.deleteSessionLog(id)
			.catch((error: unknown) =>
				console.error(`[chats] session log ${id} not deleted:`, error),
			);
	return opened ? id : null;
}

/**
 * Closes a Dev's session in a chat for a fresh one, whose log starts with the
 * note the closed one wrote. The closed session's log is archived, and its
 * helpers that ended are dropped.
 */
export async function rollOverSession(
	deps: TurnDeps,
	session: ChatSession,
	handover: string | null,
	now: Date = new Date(),
): Promise<boolean> {
	const next = await nextSession(deps, session, handover, now);
	if (next)
		await Promise.all([
			archiveSessionLog(deps, session.id),
			dropEndedHelpers(deps, { parentSessionIds: [session.id] }).catch(
				(error: unknown) =>
					console.error(`[chats] helpers of session ${session.id}:`, error),
			),
		]);
	return next !== null;
}

/** A chat session whose log was deleted: it is archived, and the chat's open session is a new one. */
export async function replaceGoneSession(
	deps: TurnDeps,
	session: ChatSession,
	now: Date = new Date(),
): Promise<{ id: string }> {
	await nextSession(deps, session, null, now);
	return openSession(session.agentId, session);
}
