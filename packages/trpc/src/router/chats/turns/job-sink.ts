import { db } from "@superset/db/client";
import { chatsJobs } from "@superset/db/schema";
import type { StartedJob } from "@superset/dev-runtime/runTurnStep";
import type { TurnRuns } from "./engine";

export type JobRow = typeof chatsJobs.$inferInsert;

export interface JobSinkDeps {
	/** Stores the row; false when the job already has one. */
	insert(row: JobRow): Promise<boolean>;
	watch: TurnRuns["watchJob"];
}

/** The job's row in the database; a repeated start of the same process adds none. */
export async function insertJob(row: JobRow): Promise<boolean> {
	const inserted = await db
		.insert(chatsJobs)
		.values(row)
		.onConflictDoNothing()
		.returning({ id: chatsJobs.id });
	return inserted.length > 0;
}

/**
 * Where a step's background jobs go: each gets its chats.jobs row and one
 * watcher, which tells the Dev when it ends. A retried step that starts the
 * same process again gets the same id, so no second row or watcher.
 */
export function jobSink(
	deps: JobSinkDeps,
	turn: { agentId: string; groupId: string; turnId: string },
) {
	return async (job: StartedJob) => {
		const added = await deps.insert({
			id: job.jobId,
			agentId: turn.agentId,
			groupId: turn.groupId,
			turnId: turn.turnId,
			kind: job.kind,
			notifyPattern: job.pattern ?? null,
		});
		if (added) await deps.watch(turn.agentId, job.jobId);
	};
}
