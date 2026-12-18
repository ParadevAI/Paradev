import { db, dbWs } from "@superset/db/client";
import { chatsJobs, chatsSessions, chatsTurns } from "@superset/db/schema";
import {
	and,
	eq,
	inArray,
	isNotNull,
	isNull,
	lt,
	ne,
	or,
	sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { BOX_JOBS_DIR } from "./background-host";
import { execIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";

/** How long an ended command or monitor may keep its row when its watcher never dropped it. */
export const STALE_JOB_MS = 60 * 60_000;
/** How long the box may take to remove the folders of ended sessions. */
const CLEAR_WAIT_MS = 5_000;
/** The box session the folder removal runs in, so it never writes into a folder it removes. */
export const TIDY_SESSION = "tidy";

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
 * one Dev or of these sessions: the job row, the helper's session with its
 * messages, and its session log. A helper a running turn still waits for is
 * kept. The logs go first, so a failed one leaves its rows to try again,
 * later each time (`logDeleteDue`).
 */
export async function dropEndedHelpers(
	deps: TurnDeps,
	of: { agentId: string } | { parentSessionIds: string[] },
): Promise<string[]> {
	if ("parentSessionIds" in of && of.parentSessionIds.length === 0) return [];
	const now = nowOf(deps);
	const ended = await db
		.select({
			id: chatsJobs.id,
			agentId: chatsJobs.agentId,
			endedAt: chatsJobs.endedAt,
			parentArchivedAt: parentSession.archivedAt,
			failedAt: helperSession.archivedAt,
		})
		.from(chatsJobs)
		.innerJoin(parentSession, eq(parentSession.id, chatsJobs.sessionId))
		.leftJoin(helperSession, sql`${helperSession.id}::text = ${chatsJobs.id}`)
		.leftJoin(chatsTurns, eq(chatsTurns.id, chatsJobs.waitingTurnId))
		.where(
			and(
				"agentId" in of
					? eq(chatsJobs.agentId, of.agentId)
					: inArray(chatsJobs.sessionId, of.parentSessionIds),
				eq(chatsJobs.kind, "helper"),
				ne(chatsJobs.status, "running"),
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
	return dropHelpers(deps, due, now);
}

async function dropHelpers(
	deps: TurnDeps,
	helpers: { id: string; agentId: string }[],
	now: Date,
): Promise<string[]> {
	if (helpers.length === 0) return [];
	const ids = helpers.map((helper) => helper.id);
	const sessions = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			inArray(
				chatsSessions.id,
				ids.filter((id) => UUID.test(id)),
			),
		);
	const fn = deps.functionTurns;
	const failed = new Set<string>();
	if (fn)
		await Promise.all(
			sessions.map(({ id }) =>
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
	const ready = helpers.filter((helper) => !failed.has(helper.id));
	if (ready.length === 0) return [];
	return dbWs.transaction(async (tx) => {
		const dropped: string[] = [];
		for (const agentId of new Set(ready.map((helper) => helper.agentId))) {
			const rows = await tx
				.delete(chatsJobs)
				.where(
					and(
						eq(chatsJobs.agentId, agentId),
						inArray(
							chatsJobs.id,
							ready
								.filter((helper) => helper.agentId === agentId)
								.map((helper) => helper.id),
						),
						eq(chatsJobs.kind, "helper"),
						ne(chatsJobs.status, "running"),
					),
				)
				.returning({ id: chatsJobs.id });
			dropped.push(...rows.map((row) => row.id));
		}
		const own = dropped.filter((id) => UUID.test(id));
		if (own.length > 0)
			await tx.delete(chatsSessions).where(inArray(chatsSessions.id, own));
		return dropped;
	});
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
	opts: { jobsDir?: string; waitMs?: number } = {},
): Promise<string[]> {
	const jobsDir = (opts.jobsDir ?? BOX_JOBS_DIR).replace(/\/+$/, "");
	const exec = await execIfUp(deps, agentId);
	if (!exec) return [];
	const listed = await exec
		.fsReadDirectory({ path: jobsDir })
		.catch(() => [] as { name: string; isDirectory: boolean }[]);
	const named = listed
		.filter((entry) => entry.isDirectory && UUID.test(entry.name))
		.map((entry) => entry.name);
	if (named.length === 0) return [];
	const [{ processes }, open, running] = await Promise.all([
		exec.processList({ status: "running" }),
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
		...processes.map((process) => process.sessionId),
		...open.map((row) => row.id),
		...running.map((row) => row.id ?? ""),
	]);
	const ended = named.filter((id) => !keep.has(id));
	if (ended.length === 0) return [];
	const started = await exec.processStart({
		callId: crypto.randomUUID(),
		sessionId: TIDY_SESSION,
		command: `rm -rf ${ended.map((id) => `'${jobsDir}/${id}'`).join(" ")}`,
		description: "remove the job folders of ended sessions",
	});
	await exec.processRead({
		sessionId: TIDY_SESSION,
		processId: started.processId,
		fromOffset: 0,
		waitMs: opts.waitMs ?? CLEAR_WAIT_MS,
	});
	return ended;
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
