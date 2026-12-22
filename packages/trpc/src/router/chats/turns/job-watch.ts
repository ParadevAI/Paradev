import { db } from "@superset/db/client";
import { chatsAgents, chatsJobs } from "@superset/db/schema";
import {
	commandEnd,
	jobLogPath,
	monitorEnd,
	monitorEvent,
	noticeText,
} from "@superset/dev-runtime/background";
import { DEFAULT_COMMAND_LIMITS } from "@superset/dev-runtime/backgroundTools";
import type { BoxClient, JobReport } from "@superset/dev-runtime/boxClient";
import { and, eq, sql } from "drizzle-orm";
import { BOX_JOBS_DIR } from "./background-host";
import { boxClientIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";
import { sendTaskNotice } from "./helpers";
import { scheduleIdleStop } from "./idle-stop";
import type { JobState } from "./job-watch-flow";
import { forgetJob } from "./tidy";

export {
	JOB_BACKOFF_MS,
	type JobState,
	type JobWatchFlow,
	runJobWatch,
} from "./job-watch-flow";

type JobRow = typeof chatsJobs.$inferSelect;

const HOUR_MS = 60 * 60_000;

async function findJob(agentId: string, jobId: string) {
	const [job] = await db
		.select()
		.from(chatsJobs)
		.where(and(eq(chatsJobs.id, jobId), eq(chatsJobs.agentId, agentId)));
	return job ?? null;
}

/** Records how the job ended, unless it ended already. */
async function closeJob(
	deps: TurnDeps,
	job: JobRow,
	fields: Pick<JobRow, "status" | "exitCode">,
) {
	await db
		.update(chatsJobs)
		.set({ ...fields, endedAt: deps.now?.() ?? new Date() })
		.where(and(eq(chatsJobs.id, job.id), eq(chatsJobs.status, "running")));
}

/**
 * A monitor's new lines: a notice in its chat. Past its notices for an hour it
 * is stopped instead, and its watcher sends the notice that says why. True
 * when it was stopped.
 */
async function monitorLines(
	deps: TurnDeps,
	box: BoxClient,
	job: JobRow,
	report: JobReport,
): Promise<boolean> {
	const now = deps.now?.() ?? new Date();
	const hourAgo = new Date(now.getTime() - HOUR_MS);
	const fresh = sql`${chatsJobs.noticesSince} is null or ${chatsJobs.noticesSince} <= ${hourAgo.toISOString()}::timestamptz`;
	const where = and(eq(chatsJobs.id, job.id), eq(chatsJobs.status, "running"));
	const [counted] = await db
		.update(chatsJobs)
		.set({
			notices: sql`case when ${fresh} then 1 else ${chatsJobs.notices} + 1 end`,
			noticesSince: sql`case when ${fresh} then ${now.toISOString()}::timestamptz else ${chatsJobs.noticesSince} end`,
		})
		.where(where)
		.returning({ notices: chatsJobs.notices });
	if (!counted) return false;
	if (counted.notices <= DEFAULT_COMMAND_LIMITS.monitorPerHour) {
		await sendTaskNotice(
			deps,
			job,
			noticeText(
				{ id: job.id, kind: "monitor" },
				monitorEvent(
					job.description ?? "monitor",
					report.lines,
					job.sessionId
						? jobLogPath(BOX_JOBS_DIR, job.sessionId, job.id)
						: undefined,
					report.capped ? report.lines.length : undefined,
				),
			),
		);
		return false;
	}
	const [stopped] = await db
		.update(chatsJobs)
		.set({ status: "killed", stopReason: "flooded", endedAt: now })
		.where(where)
		.returning({ id: chatsJobs.id });
	if (!stopped || !job.sessionId) return Boolean(stopped);
	await box
		.kill({ sessionId: job.sessionId, jobId: job.id })
		.catch((error: unknown) =>
			console.error(`[chats] monitor ${job.id}: not stopped:`, error),
		);
	return true;
}

/**
 * Brings a running job's row in line with its box: a monitor's lines not
 * taken yet become notices, and an end the box shows is recorded as the box
 * says it. "running" while the box says so.
 */
async function syncJob(
	deps: TurnDeps,
	box: BoxClient,
	job: JobRow & { sessionId: string },
): Promise<JobState> {
	const report = await box.jobStatus({
		sessionId: job.sessionId,
		jobId: job.id,
		take: job.kind === "monitor",
	});
	if (report && report.lines.length > 0 && job.kind === "monitor") {
		if (await monitorLines(deps, box, job, report)) return "ended";
	}
	if (report?.status === "running") return "running";
	await closeJob(
		deps,
		job,
		report
			? { status: report.status, exitCode: report.exitCode }
			: { status: "lost", exitCode: null },
	);
	return "ended";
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
	try {
		const box = await boxClientIfUp(deps, agentId);
		if (!box || !job.sessionId) {
			await closeJob(deps, job, { status: "lost", exitCode: null });
			return "ended";
		}
		return await syncJob(deps, box, { ...job, sessionId: job.sessionId });
	} catch (error) {
		console.error(`[chats] job ${jobId} of ${agentId}: no answer:`, error);
		return "running";
	}
}

const OUTPUT_TAIL_CHARS = 2000;
const OUTPUT_TAIL_BYTES = OUTPUT_TAIL_CHARS * 4;

/** The end of a job's output, read from its box; null when the box is down or does not answer. */
export async function jobOutputTail(
	deps: TurnDeps,
	job: Pick<JobRow, "agentId" | "id" | "sessionId">,
): Promise<string | null> {
	try {
		const box = await boxClientIfUp(deps, job.agentId);
		if (!box || !job.sessionId) return null;
		const report = await box.jobStatus({
			sessionId: job.sessionId,
			jobId: job.id,
			tailBytes: OUTPUT_TAIL_BYTES,
		});
		return report?.tail?.slice(-OUTPUT_TAIL_CHARS) ?? null;
	} catch (error) {
		console.error(`[chats] job ${job.id} of ${job.agentId}: no output:`, error);
		return null;
	}
}

/** What the Dev is told when one of its commands or monitors ends, with the end of its output when it was read. */
export function jobNotice(job: JobRow, output: string | null = null): string {
	const how =
		job.stopReason === "flooded"
			? ("flooded" as const)
			: job.status === "timed_out"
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
		{ id: job.id, kind: job.kind },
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
			jobNotice(job, await jobOutputTail(deps, job)),
		);
	}
	await forgetJob(agentId, jobId).catch((error: unknown) =>
		console.error(`[chats] job ${jobId} of ${agentId}: not dropped:`, error),
	);
	// A throw here retries the step, and the retry would send its notice again.
	await scheduleIdleStop(deps, agentId).catch((error: unknown) =>
		console.error(`[chats] job ${jobId} of ${agentId}: no idle stop:`, error),
	);
}
