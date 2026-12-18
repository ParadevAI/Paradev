import { db } from "@superset/db/client";
import { chatsAgents, chatsJobs } from "@superset/db/schema";
import {
	commandEnd,
	jobLogPath,
	monitorEnd,
	noticeText,
} from "@superset/dev-runtime/background";
import { DEFAULT_COMMAND_LIMITS } from "@superset/dev-runtime/backgroundTools";
import type { BoxHost } from "@superset/dev-runtime/boxHost";
import { MAX_CHUNK_BYTES } from "@superset/exec-server/protocol";
import { and, eq } from "drizzle-orm";
import { BOX_JOBS_DIR } from "./background-host";
import { execIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";
import { sendTaskNotice } from "./helpers";
import type { JobState } from "./job-watch-flow";
import { forgetJob } from "./tidy";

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
	fields: {
		status: JobStatus;
		exitCode: number | null;
		stopReason?: "limit";
	},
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
		...(found?.status === "timed_out" ? { stopReason: "limit" as const } : {}),
	});
	return "ended";
}

const OUTPUT_TAIL_CHARS = 2000;
const OUTPUT_TAIL_BYTES = OUTPUT_TAIL_CHARS * 4;
const OUTPUT_END_READS = 64;

type ReadAt = (
	fromOffset: number,
) => Promise<{ chunk: string; nextOffset: number }>;

/**
 * The byte length of an ended job's output. A read gives at most
 * MAX_CHUNK_BYTES and stops at the end, and a read past the end is empty, so
 * the end is found by doubling the offset and then halving the gap.
 */
async function outputEnd(read: ReadAt): Promise<number> {
	let atLeast = 0;
	let below: number | null = null;
	let probe = 0;
	for (let reads = 0; reads < OUTPUT_END_READS; reads++) {
		const out = await read(probe);
		if (out.chunk === "") {
			if (probe <= atLeast) return atLeast;
			below = probe;
		} else if (out.nextOffset - probe < MAX_CHUNK_BYTES) {
			return out.nextOffset;
		} else {
			atLeast = out.nextOffset;
		}
		probe = below === null ? atLeast * 2 : Math.floor((atLeast + below) / 2);
	}
	return atLeast;
}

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
		const read: ReadAt = (fromOffset) =>
			exec.processRead({
				sessionId: found.sessionId,
				processId: jobId,
				fromOffset,
				waitMs: 0,
			});
		const end = await outputEnd(read);
		const { chunk } = await read(Math.max(0, end - OUTPUT_TAIL_BYTES));
		return chunk.slice(-OUTPUT_TAIL_CHARS);
	} catch (error) {
		console.error(`[chats] job ${jobId} of ${agentId}: no output:`, error);
		return null;
	}
}

/** What the Dev is told when one of its commands or monitors ends, with the end of its output when it was read. */
export function jobNotice(job: JobRow, output: string | null = null): string {
	const how =
		job.stopReason === "flooded"
			? ("flooded" as const)
			: job.stopReason === "limit"
				? ("expired" as const)
				: job.status === "lost"
					? ("lost" as const)
					: ("exited" as const);
	const base = {
		description: job.description ?? job.kind,
		exitCode: job.exitCode,
		lifeMs: job.lifeMs ?? 0,
		outputFile: jobLogPath(BOX_JOBS_DIR, job.sessionId ?? "", job.id),
		output: output ?? "",
	};
	return noticeText(
		{ id: job.id, kind: job.kind === "helper" ? "agent" : job.kind },
		job.kind === "monitor"
			? monitorEnd({
					...base,
					how,
					perHour: DEFAULT_COMMAND_LIMITS.monitorPerHour,
				})
			: commandEnd({ ...base, how: how === "flooded" ? "exited" : how }),
	);
}

/**
 * A job ended: the Dev was busy until now, and hears of it in a notice turn
 * in the job's chat. A job that was killed on purpose brings no notice. Then
 * its row goes, as the notice has all of it; its log stays in the box.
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
	if (job.status !== "killed" || job.stopReason === "flooded") {
		await sendTaskNotice(
			deps,
			job,
			jobNotice(job, await jobOutputTail(deps, agentId, jobId)),
		);
	}
	await forgetJob(agentId, jobId).catch((error: unknown) =>
		console.error(`[chats] job ${jobId} of ${agentId}: not dropped:`, error),
	);
	// A throw here retries the step, and the retry would send its notice again.
	await deps.turnRuns
		.idleStop(agentId)
		.catch((error: unknown) =>
			console.error(`[chats] job ${jobId} of ${agentId}: no idle stop:`, error),
		);
}
