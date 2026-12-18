import { db, dbWs } from "@superset/db/client";
import { chatsAgents, chatsJobs, chatsSessions } from "@superset/db/schema";
import type {
	BackgroundHost,
	TaskKind,
	TaskRecord,
	TaskStatus,
} from "@superset/dev-runtime/background";
import { and, count, desc, eq, or, sql } from "drizzle-orm";
import { execIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";

type JobRow = typeof chatsJobs.$inferSelect;
type JobKind = JobRow["kind"];

/** Where the box's exec/v1 server keeps each process's log. */
export const BOX_JOBS_DIR = "/agent/.exec/jobs";

/** The chat's background work a list shows. */
const LISTED = 30;

export const jobKindOf = (kind: TaskKind): JobKind =>
	kind === "agent" ? "helper" : kind;

export function taskStatusOf(
	row: Pick<JobRow, "status" | "exitCode">,
): TaskStatus {
	if (row.status === "running") return "running";
	if (row.status === "killed") return "stopped";
	if (row.status === "lost") return "lost";
	return row.exitCode === 0 ? "completed" : "failed";
}

/** A job row as the Dev's tools see it. */
export function taskRecord(
	row: JobRow,
	name: string | null = null,
): TaskRecord {
	return {
		id: row.id,
		...(name ? { name } : {}),
		kind: row.kind === "helper" ? "agent" : row.kind,
		sessionId: row.sessionId ?? "",
		description: row.description ?? row.kind,
		...(row.agentType ? { agentType: row.agentType } : {}),
		background: row.background,
		status: taskStatusOf(row),
		startedAt: row.startedAt.toISOString(),
		...(row.endedAt ? { endedAt: row.endedAt.toISOString() } : {}),
	};
}

/** The step that runs the tools: the Dev, its chat, the turn and the session. */
export interface BackgroundScope {
	agentId: string;
	groupId: string;
	turnId: string;
	sessionId: string;
}

const helperSession = sql`${chatsSessions.id}::text = ${chatsJobs.id}`;

/** Ends a running process in the Dev's box; a box that is down has nothing to end. */
async function terminate(deps: TurnDeps, agentId: string, row: JobRow) {
	const exec = await execIfUp(deps, agentId);
	if (!exec || !row.sessionId) return;
	await exec
		.processTerminate({ sessionId: row.sessionId, processId: row.id })
		.catch((error: unknown) =>
			console.error(`[chats] job ${row.id} of ${agentId}: not ended:`, error),
		);
}

/**
 * The Dev's background work in a chat, as chats.jobs rows: commands and
 * monitors in its box, and its helpers. A started command gets its row and
 * one watcher, which sends its notice; a retried step that starts the same
 * process again adds neither.
 */
export function backgroundHost(
	deps: TurnDeps,
	scope: BackgroundScope,
): BackgroundHost {
	const inChat = and(
		eq(chatsJobs.agentId, scope.agentId),
		eq(chatsJobs.groupId, scope.groupId),
	);
	const find = async (ref: string) => {
		const [found] = await db
			.select({ row: chatsJobs, name: chatsSessions.name })
			.from(chatsJobs)
			.leftJoin(chatsSessions, helperSession)
			.where(
				and(inChat, or(eq(chatsJobs.id, ref), eq(chatsSessions.name, ref))),
			)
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
					.select({ id: chatsJobs.id })
					.from(chatsJobs)
					.where(
						and(
							eq(chatsJobs.agentId, scope.agentId),
							eq(chatsJobs.id, record.id),
						),
					);
				if (known) return "known";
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
					notifyPattern: record.pattern ?? null,
					lifeMs: record.lifeMs,
					startedAt: deps.now?.() ?? new Date(),
				});
				return "added";
			});
			if (outcome === "added")
				await deps.turnRuns.watchJob(scope.agentId, record.id);
			return outcome !== "full";
		},
		async stop(id) {
			const found = await find(id);
			if (!found || found.row.status !== "running") return undefined;
			const stopped = await db
				.update(chatsJobs)
				.set({ status: "killed", endedAt: deps.now?.() ?? new Date() })
				.where(
					and(
						eq(chatsJobs.agentId, scope.agentId),
						eq(chatsJobs.id, found.row.id),
						eq(chatsJobs.status, "running"),
					),
				)
				.returning({ id: chatsJobs.id });
			if (stopped.length === 0) return undefined;
			if (found.row.kind !== "helper")
				await terminate(deps, scope.agentId, found.row);
			return {};
		},
		async get(ref) {
			const found = await find(ref);
			return found ? taskRecord(found.row, found.name) : undefined;
		},
		async inChat() {
			const rows = await db
				.select({ row: chatsJobs, name: chatsSessions.name })
				.from(chatsJobs)
				.leftJoin(chatsSessions, helperSession)
				.where(inChat)
				.orderBy(desc(chatsJobs.startedAt))
				.limit(LISTED);
			return rows.map(({ row, name }) => taskRecord(row, name));
		},
		async running(kind) {
			const [found] = await db
				.select({ n: count() })
				.from(chatsJobs)
				.where(
					and(
						eq(chatsJobs.agentId, scope.agentId),
						eq(chatsJobs.kind, jobKindOf(kind)),
						eq(chatsJobs.status, "running"),
					),
				);
			return found?.n ?? 0;
		},
	};
}
