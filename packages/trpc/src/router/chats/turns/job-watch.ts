import { db } from "@superset/db/client";
import { chatsAgents, chatsJobs, chatsTurns } from "@superset/db/schema";
import type { BoxHost } from "@superset/dev-runtime/boxHost";
import { and, eq } from "drizzle-orm";
import { execIfUp } from "./box-exec";
import { enqueueNoticeTurn, type TurnDeps } from "./engine";
import type { JobState } from "./job-watch-flow";
import { formatTime } from "./turn-header";

export {
	JOB_BACKOFF_MS,
	type JobState,
	type JobWatchFlow,
	runJobWatch,
} from "./job-watch-flow";

type JobRow = typeof chatsJobs.$inferSelect;
type JobStatus = JobRow["status"];
type BoxProcess = Awaited<
	ReturnType<BoxHost["processList"]>
>["processes"][number];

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

const OUTPUT_TAIL_CHARS = 2000;
const OUTPUT_READS = 8;

/** The end of a job's output, read from its box; null when the box is down or does not answer. */
export async function jobOutputTail(
	deps: TurnDeps,
	agentId: string,
	jobId: string,
): Promise<string | null> {
	try {
		const exec = await execIfUp(deps, agentId);
		if (!exec) return null;
		const { processes } = await exec.processList({ status: "all" });
		const found = processes.find((process) => process.processId === jobId);
		if (!found) return null;
		let tail = "";
		let fromOffset = 0;
		for (let read = 0; read < OUTPUT_READS; read++) {
			const out = await exec.processRead({
				sessionId: found.sessionId,
				processId: jobId,
				fromOffset,
				waitMs: 0,
			});
			tail = (tail + out.chunk).slice(-OUTPUT_TAIL_CHARS);
			if (out.chunk === "" || out.nextOffset === fromOffset) break;
			fromOffset = out.nextOffset;
		}
		return tail;
	} catch (error) {
		console.error(`[chats] job ${jobId} of ${agentId}: no output:`, error);
		return null;
	}
}

/** What the Dev is told when one of its jobs ends, with the end of its output when it was read. */
export function jobNotice(
	job: JobRow,
	outputTail: string | null = null,
): string {
	const how =
		job.status === "lost"
			? "was lost: its box stopped or restarted before it ended, so its exit code is unknown"
			: job.exitCode === null
				? `ended (${job.status}) with no exit code`
				: `exited with code ${job.exitCode}`;
	const output =
		outputTail === null
			? `Its output: process/read with process id "${job.id}".`
			: outputTail.trim() === ""
				? "It wrote no output."
				: `The end of its output:\n<output>\n${outputTail.trimEnd()}\n</output>`;
	return [
		`Your ${job.kind} job "${job.id}", started ${formatTime(job.startedAt)}, ${how}.`,
		output,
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
			jobNotice(job, await jobOutputTail(deps, agentId, jobId)),
		).catch((error: unknown) =>
			console.error(`[chats] job ${jobId} of ${agentId}: no notice:`, error),
		);
	}
	await deps.turnRuns.idleStop(agentId);
}
