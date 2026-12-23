import { db } from "@superset/db/client";
import {
	chatsHelpers,
	chatsJobs,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import { DEFAULT_COMMAND_LIMITS } from "@superset/dev-runtime/backgroundTools";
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
	sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { TurnDeps } from "./engine";

/** How long an ended command or monitor may keep its row when its watcher never dropped it. */
export const STALE_JOB_MS = 60 * 60_000;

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

/** How long a job with no recorded limit may run: the longest a command may ask for. */
const LONGEST_LIFE_MS = DEFAULT_COMMAND_LIMITS.backgroundMaxMs;

/** Drops the Dev's commands and monitors whose watcher did not drop them in time: ended ones, and running ones long past their time limit. */
export async function forgetStaleJobs(deps: TurnDeps, agentId: string) {
	const before = new Date(nowOf(deps).getTime() - STALE_JOB_MS);
	await db
		.delete(chatsJobs)
		.where(
			and(
				eq(chatsJobs.agentId, agentId),
				inArray(chatsJobs.kind, ["shell", "monitor"]),
				or(
					and(ne(chatsJobs.status, "running"), lt(chatsJobs.endedAt, before)),
					and(
						eq(chatsJobs.status, "running"),
						sql`${chatsJobs.startedAt} + coalesce(${chatsJobs.lifeMs}, ${LONGEST_LIFE_MS}) * interval '1 millisecond' < ${before.toISOString()}::timestamptz`,
					),
				),
			),
		);
}

/** Lets the log of a session that has ended expire on the realtime service. One that is not archived is logged and left. */
export async function archiveSessionLog(
	deps: Pick<TurnDeps, "functionTurns">,
	sessionId: string,
) {
	await deps.functionTurns
		?.archiveSessionLog(sessionId)
		.catch(logged(`session log ${sessionId} not archived`));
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
 * What the Dev's ended work leaves behind, cleared: stale command and monitor
 * rows, and ended helpers of ended sessions. Each part that fails is logged
 * and runs again next time.
 */
export async function tidyDev(deps: TurnDeps, agentId: string) {
	await Promise.all([
		forgetStaleJobs(deps, agentId).catch(logged(`jobs of ${agentId}`)),
		dropEndedHelpers(deps, { agentId }).catch(logged(`helpers of ${agentId}`)),
	]);
}
