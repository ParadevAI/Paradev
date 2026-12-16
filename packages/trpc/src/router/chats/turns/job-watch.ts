import { db } from "@superset/db/client";
import { chatsAgents, chatsJobs, chatsTurns } from "@superset/db/schema";
import type { BoxHost } from "@superset/dev-runtime/boxHost";
import { and, eq } from "drizzle-orm";
import { execIfUp } from "./box-exec";
import { enqueueNoticeTurn, type TurnDeps } from "./engine";
import { formatTime } from "./turn-header";

/**
 * How long the watcher waits for the box's event before it asks the box. The
 * last wait repeats, so a job whose event is lost is found within it.
 */
export const JOB_BACKOFF_MS = [
	10_000, 20_000, 40_000, 80_000, 160_000, 240_000,
] as const;

const backoffAt = (index: number) =>
	JOB_BACKOFF_MS[Math.min(index, JOB_BACKOFF_MS.length - 1)] as number;

type JobRow = typeof chatsJobs.$inferSelect;
type JobStatus = JobRow["status"];
type BoxProcess = Awaited<
	ReturnType<BoxHost["processList"]>
>["processes"][number];

/** Where a job is: still running, ended (its row says how), or its row is gone with its Dev or chat. */
export type JobState = "running" | "ended" | "gone";

export interface JobWatchFlow {
	/** True when the box's event came, false after `ms`. */
	untilEvent(ms: number): Promise<boolean>;
	check(): Promise<JobState>;
	end(): Promise<void>;
}

/** One job, from its start to its end: wait for the event or the backoff, then check. */
export async function runJobWatch(flow: JobWatchFlow): Promise<JobState> {
	// Called unbound: a workflow step called as a method has its `this` serialized as an argument.
	const { untilEvent, check, end } = flow;
	for (let attempt = 0; ; attempt++) {
		await untilEvent(backoffAt(attempt));
		const state = await check();
		if (state === "running") continue;
		if (state === "ended") await end();
		return state;
	}
}

const statusOf = (status: BoxProcess["status"]): JobStatus => {
	if (status === "running" || status === "killed" || status === "lost") {
		return status;
	}
	return "exited";
};

async function findJob(agentId: string, jobId: string) {
	const [job] = await db
		.select()
		.from(chatsJobs)
		.where(and(eq(chatsJobs.agentId, agentId), eq(chatsJobs.id, jobId)));
	return job ?? null;
}

async function closeJob(
	deps: TurnDeps,
	job: JobRow,
	fields: { status: JobStatus; exitCode: number | null },
) {
	await db
		.update(chatsJobs)
		.set({ ...fields, endedAt: deps.now?.() ?? new Date() })
		.where(
			and(
				eq(chatsJobs.agentId, job.agentId),
				eq(chatsJobs.id, job.id),
				eq(chatsJobs.status, "running"),
			),
		);
}

/**
 * Whether the job still runs, by its row and then by the box. A stopped box
 * is not started to ask: its job is lost. A box that does not answer is
 * asked again later.
 */
export async function checkJob(
	deps: TurnDeps,
	agentId: string,
	jobId: string,
): Promise<JobState> {
	const job = await findJob(agentId, jobId);
	if (!job) return "gone";
	if (job.status !== "running") return "ended";
	let processes: BoxProcess[];
	try {
		const exec = await execIfUp(deps, agentId);
		if (!exec) {
			await closeJob(deps, job, { status: "lost", exitCode: null });
			return "ended";
		}
		({ processes } = await exec.processList({ status: "all" }));
	} catch (error) {
		console.error(`[chats] job ${jobId} of ${agentId}: no answer:`, error);
		return "running";
	}
	const found = processes.find((process) => process.processId === jobId);
	if (found?.status === "running") return "running";
	await closeJob(deps, job, {
		status: found ? statusOf(found.status) : "lost",
		exitCode: found?.exitCode ?? null,
	});
	return "ended";
}

/** What the Dev is told when one of its jobs ends. */
export function jobNotice(job: JobRow): string {
	const how =
		job.status === "lost"
			? "was lost: its box stopped or restarted before it ended, so its exit code is unknown"
			: job.exitCode === null
				? `ended (${job.status}) with no exit code`
				: `exited with code ${job.exitCode}`;
	return [
		`Your ${job.kind} job "${job.id}", started ${formatTime(job.startedAt)}, ${how}.`,
		`Its output: process/read with process id "${job.id}".`,
	].join("\n");
}

/**
 * A job ended: the Dev was busy until now, and hears of it in a notice turn
 * in the job's chat. A job that was killed on purpose brings no notice.
 */
export async function endJob(
	deps: TurnDeps,
	agentId: string,
	jobId: string,
): Promise<void> {
	const job = await findJob(agentId, jobId);
	if (!job) return;
	await db
		.update(chatsAgents)
		.set({ lastActiveAt: job.endedAt ?? deps.now?.() ?? new Date() })
		.where(eq(chatsAgents.id, agentId));
	if (job.status !== "killed") {
		const [turn] = job.turnId
			? await db
					.select({ userId: chatsTurns.userId })
					.from(chatsTurns)
					.where(eq(chatsTurns.id, job.turnId))
			: [];
		await enqueueNoticeTurn(
			deps,
			{ agentId, groupId: job.groupId, userId: turn?.userId ?? null },
			jobNotice(job),
		).catch((error: unknown) =>
			console.error(`[chats] job ${jobId} of ${agentId}: no notice:`, error),
		);
	}
	await deps.turnRuns.idleStop(agentId);
}
