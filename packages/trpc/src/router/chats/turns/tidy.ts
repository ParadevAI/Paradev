import { db } from "@superset/db/client";
import {
	chatsHelpers,
	chatsJobs,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import {
	and,
	eq,
	inArray,
	isNotNull,
	isNull,
	lt,
	ne,
	notExists,
	or,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { boxClientIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";

/** How long an ended command or monitor may keep its row when its watcher never dropped it. */
export const STALE_JOB_MS = 60 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const logged = (what: string) => (error: unknown) =>
	console.error(`[chats] tidy: ${what}:`, error);

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

/** Drops an ended command or monitor once its end notice is sent: tools that name it then find no such task. */
export async function forgetJob(agentId: string, jobId: string) {
	await db
		.delete(chatsJobs)
		.where(
			and(
				eq(chatsJobs.agentId, agentId),
				eq(chatsJobs.id, jobId),
				inArray(chatsJobs.kind, ["shell", "monitor"]),
				ne(chatsJobs.status, "running"),
			),
		);
}

/** Drops the Dev's ended commands and monitors whose watcher did not drop them in time. */
export async function forgetStaleJobs(deps: TurnDeps, agentId: string) {
	await db
		.delete(chatsJobs)
		.where(
			and(
				eq(chatsJobs.agentId, agentId),
				inArray(chatsJobs.kind, ["shell", "monitor"]),
				ne(chatsJobs.status, "running"),
				lt(chatsJobs.endedAt, new Date(nowOf(deps).getTime() - STALE_JOB_MS)),
			),
		);
}

const parentSession = alias(chatsSessions, "parent_session");
const helperSession = alias(chatsSessions, "helper_session");

/** The shortest and the longest wait before a failed log delete is tried again. */
export const LOG_RETRY_MIN_MS = 60_000;
export const LOG_RETRY_MAX_MS = 6 * 60 * 60_000;

/**
 * Whether a helper's log delete is due: its first try, or a try after the last
 * failed one once as long again has passed as the deletes have failed.
 */
export function logDeleteDue(
	times: { droppableAt: Date; failedAt: Date | null },
	now: Date,
): boolean {
	if (!times.failedAt) return true;
	const failingMs = times.failedAt.getTime() - times.droppableAt.getTime();
	const waitMs = Math.min(
		LOG_RETRY_MAX_MS,
		Math.max(LOG_RETRY_MIN_MS, failingMs),
	);
	return now.getTime() - times.failedAt.getTime() >= waitMs;
}

/**
 * Deletes the ended helpers whose starting session has ended (archived), of
 * one Dev or of these sessions: the helper's session, with its row, and its
 * session log. A helper a running turn still waits for is kept. The logs go
 * first, so a failed one leaves its rows to try again, later each time
 * (`logDeleteDue`).
 */
export async function dropEndedHelpers(
	deps: TurnDeps,
	of: { agentId: string } | { parentSessionIds: string[] },
): Promise<string[]> {
	if ("parentSessionIds" in of && of.parentSessionIds.length === 0) return [];
	const now = nowOf(deps);
	const ended = await db
		.select({
			id: chatsHelpers.sessionId,
			endedAt: chatsHelpers.endedAt,
			parentArchivedAt: parentSession.archivedAt,
			failedAt: helperSession.archivedAt,
		})
		.from(chatsHelpers)
		.innerJoin(helperSession, eq(helperSession.id, chatsHelpers.sessionId))
		.innerJoin(
			parentSession,
			eq(parentSession.id, helperSession.parentSessionId),
		)
		.leftJoin(chatsTurns, eq(chatsTurns.id, chatsHelpers.waitingTurnId))
		.where(
			and(
				"agentId" in of
					? eq(helperSession.agentId, of.agentId)
					: inArray(helperSession.parentSessionId, of.parentSessionIds),
				ne(chatsHelpers.status, "running"),
				isNotNull(parentSession.archivedAt),
				or(isNull(chatsTurns.id), eq(chatsTurns.status, "ended")),
			),
		);
	const due = ended.filter((helper) =>
		logDeleteDue(
			{
				droppableAt: new Date(
					Math.max(
						helper.parentArchivedAt?.getTime() ?? 0,
						helper.endedAt?.getTime() ?? 0,
					),
				),
				failedAt: helper.failedAt,
			},
			now,
		),
	);
	return dropHelpers(
		deps,
		due.map((helper) => helper.id),
		now,
	);
}

async function dropHelpers(
	deps: TurnDeps,
	ids: string[],
	now: Date,
): Promise<string[]> {
	if (ids.length === 0) return [];
	const fn = deps.functionTurns;
	const failed = new Set<string>();
	if (fn)
		await Promise.all(
			ids.map((id) =>
				fn.deleteSessionLog(id).catch((error: unknown) => {
					failed.add(id);
					logged(`session log ${id} not deleted`)(error);
				}),
			),
		);
	// A helper's session is archived at its last failed log delete: the next try waits on it.
	if (failed.size > 0)
		await db
			.update(chatsSessions)
			.set({ archivedAt: now })
			.where(inArray(chatsSessions.id, [...failed]));
	const ready = ids.filter((id) => !failed.has(id));
	if (ready.length === 0) return [];
	const dropped = await db
		.delete(chatsSessions)
		.where(
			and(
				inArray(chatsSessions.id, ready),
				eq(chatsSessions.kind, "helper"),
				notExists(
					db
						.select({ id: chatsHelpers.sessionId })
						.from(chatsHelpers)
						.where(
							and(
								eq(chatsHelpers.sessionId, chatsSessions.id),
								eq(chatsHelpers.status, "running"),
							),
						),
				),
			),
		)
		.returning({ id: chatsSessions.id });
	return dropped.map((row) => row.id);
}

/**
 * Removes from the Dev's box the job folders of sessions that ended (archived
 * or deleted) and run nothing now. A box that is down is not started: its
 * folders go the next time this runs while it is up. Returns the sessions
 * whose folders it removed.
 */
export async function clearJobFolders(
	deps: TurnDeps,
	agentId: string,
): Promise<string[]> {
	const box = await boxClientIfUp(deps, agentId);
	if (!box) return [];
	const named = (await box.jobSessions()).filter((name) => UUID.test(name));
	if (named.length === 0) return [];
	const [open, running] = await Promise.all([
		db
			.select({ id: chatsSessions.id })
			.from(chatsSessions)
			.where(
				and(inArray(chatsSessions.id, named), isNull(chatsSessions.archivedAt)),
			),
		db
			.select({ id: chatsJobs.sessionId })
			.from(chatsJobs)
			.where(
				and(
					eq(chatsJobs.agentId, agentId),
					inArray(chatsJobs.sessionId, named),
					eq(chatsJobs.status, "running"),
				),
			),
	]);
	const keep = new Set([
		...open.map((row) => row.id),
		...running.map((row) => row.id ?? ""),
	]);
	const ended = named.filter((id) => !keep.has(id));
	if (ended.length === 0) return [];
	return box.clearJobFolders({ sessions: ended });
}

/**
 * What the Dev's ended work leaves behind, cleared: stale command and monitor
 * rows, ended helpers of ended sessions, and their folders in its box when it
 * is up. Each part that fails is logged and runs again next time.
 */
export async function tidyDev(deps: TurnDeps, agentId: string) {
	await Promise.all([
		forgetStaleJobs(deps, agentId).catch(logged(`jobs of ${agentId}`)),
		dropEndedHelpers(deps, { agentId }).catch(logged(`helpers of ${agentId}`)),
	]);
	await clearJobFolders(deps, agentId).catch(logged(`folders of ${agentId}`));
}
