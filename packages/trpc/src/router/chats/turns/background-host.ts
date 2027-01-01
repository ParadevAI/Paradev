import { db, dbWs } from "@superset/db/client";
import { chatsAgents, chatsJobs, chatsTurns } from "@superset/db/schema";
import type {
	BackgroundHost,
	TaskKind,
	TaskRecord,
	TaskStatus,
} from "@superset/dev-runtime/background";
import { BOX_DIRS } from "@superset/dev-runtime/boxClient";
import { and, count, desc, eq, sql } from "drizzle-orm";
import type { Place } from "../threads/place";
import { boxClientIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";

type JobRow = typeof chatsJobs.$inferSelect;
type JobKind = JobRow["kind"];

/** Where the box keeps each job's log, by session. */
export const BOX_JOBS_DIR = BOX_DIRS.jobs;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The chat's background work a list shows. */
const LISTED = 30;

export const jobKindOf = (kind: TaskKind): JobKind | null =>
	kind === "agent" ? null : kind;

export function taskStatusOf(
	row: Pick<JobRow, "status" | "exitCode">,
): TaskStatus {
	if (row.status === "running") return "running";
	if (row.status === "killed") return "stopped";
	if (row.status === "lost") return "lost";
	return row.status === "done" ? "completed" : "failed";
}

/** A job row as the Dev's tools see it. */
export function taskRecord(row: JobRow): TaskRecord {
	return {
		id: row.id,
		kind: row.kind,
		sessionId: row.sessionId ?? "",
		description: row.description ?? row.kind,
		background: true,
		status: taskStatusOf(row),
		startedAt: row.startedAt.toISOString(),
		...(row.endedAt ? { endedAt: row.endedAt.toISOString() } : {}),
	};
}

/** The step that runs the tools: the Dev, its chat, the turn and the session. */
export interface BackgroundScope extends Place {
	agentId: string;
	turnId: string;
	sessionId: string;
}

/** Ends a running process in the Dev's box; a box that is down has nothing to end. */
async function terminate(deps: TurnDeps, agentId: string, row: JobRow) {
	const box = await boxClientIfUp(deps, agentId);
	if (!box || !row.sessionId) return;
	await box
		.kill({ sessionId: row.sessionId, jobId: row.id })
		.catch((error: unknown) =>
			console.error(`[chats] job ${row.id} of ${agentId}: not ended:`, error),
		);
}

/**
 * The Dev's commands and monitors in a chat, as chats.jobs rows. A started command gets its row and
 * one watcher, which sends its notice; a retried step that starts the same
 * process again adds no other row.
 */
export function backgroundHost(
	deps: TurnDeps,
	scope: BackgroundScope,
): BackgroundHost {
	// A job is in its turn's place; one whose turn is gone is in the main conversation.
	const inThread = db
		.select({ threadId: chatsTurns.threadId })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, chatsJobs.turnId));
	const inChat = and(
		eq(chatsJobs.agentId, scope.agentId),
		eq(chatsJobs.groupId, scope.groupId),
		scope.threadId === null
			? sql`(${inThread}) is null`
			: sql`(${inThread}) = ${scope.threadId}`,
	);
	const find = async (ref: string) => {
		if (!UUID.test(ref)) return undefined;
		const [found] = await db
			.select()
			.from(chatsJobs)
			.where(and(inChat, eq(chatsJobs.id, ref)))
			.orderBy(desc(chatsJobs.startedAt))
			.limit(1);
		return found;
	};
	return {
		async start({ limit, ...record }) {
			// Under the Dev's row lock, so starts in its other sessions count and record in turn.
			const outcome = await dbWs.transaction(async (tx) => {
				await tx
					.select({ id: chatsAgents.id })
					.from(chatsAgents)
					.where(eq(chatsAgents.id, scope.agentId))
					.for("update");
				const [known] = await tx
					.select({ status: chatsJobs.status })
					.from(chatsJobs)
					.where(eq(chatsJobs.id, record.id));
				if (known) return known.status === "running" ? "recorded" : "ended";
				if (limit !== undefined) {
					const [running] = await tx
						.select({ n: count() })
						.from(chatsJobs)
						.where(
							and(
								eq(chatsJobs.agentId, scope.agentId),
								eq(chatsJobs.kind, record.kind),
								eq(chatsJobs.status, "running"),
							),
						);
					if ((running?.n ?? 0) >= limit) return "full";
				}
				await tx.insert(chatsJobs).values({
					id: record.id,
					agentId: scope.agentId,
					groupId: scope.groupId,
					turnId: scope.turnId,
					sessionId: scope.sessionId,
					kind: record.kind,
					description: record.description,
					lifeMs: record.lifeMs,
					startedAt: deps.now?.() ?? new Date(),
				});
				return "recorded";
			});
			// A step that died right here left the row with no watch. A second watch of one job ends at once: its hook is taken.
			if (outcome === "recorded") {
				try {
					await deps.turnRuns.watchJob(scope.agentId, record.id);
				} catch (error) {
					await db.delete(chatsJobs).where(eq(chatsJobs.id, record.id));
					throw error;
				}
			}
			return outcome !== "full";
		},
		async stop(id) {
			const found = await find(id);
			if (!found || found.status !== "running") return undefined;
			const stopped = await db
				.update(chatsJobs)
				.set({ status: "killed", endedAt: deps.now?.() ?? new Date() })
				.where(and(eq(chatsJobs.id, found.id), eq(chatsJobs.status, "running")))
				.returning({ id: chatsJobs.id });
			if (stopped.length === 0) return undefined;
			await terminate(deps, scope.agentId, found);
			return {};
		},
		async get(ref) {
			const found = await find(ref);
			return found ? taskRecord(found) : undefined;
		},
		async inChat() {
			const rows = await db
				.select()
				.from(chatsJobs)
				.where(inChat)
				.orderBy(desc(chatsJobs.startedAt))
				.limit(LISTED);
			return rows.map((row) => taskRecord(row));
		},
		async running(kind) {
			const jobKind = jobKindOf(kind);
			if (!jobKind) return 0;
			const [found] = await db
				.select({ n: count() })
				.from(chatsJobs)
				.where(
					and(
						eq(chatsJobs.agentId, scope.agentId),
						eq(chatsJobs.kind, jobKind),
						eq(chatsJobs.status, "running"),
					),
				);
			return found?.n ?? 0;
		},
	};
}
