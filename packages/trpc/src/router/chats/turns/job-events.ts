import { db } from "@superset/db/client";
import { chatsJobs } from "@superset/db/schema";
import {
	jobLogPath,
	monitorEvent,
	noticeText,
} from "@superset/dev-runtime/background";
import { DEFAULT_COMMAND_LIMITS } from "@superset/dev-runtime/backgroundTools";
import {
	events,
	MAX_MATCHED_LINES,
	type ProcessStatus,
} from "@superset/exec-server/protocol";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { BOX_JOBS_DIR } from "./background-host";
import { BoxRequestError, boxDev } from "./box-auth";
import { execIfUp } from "./box-exec";
import type { BoxKeys } from "./box-tokens";
import type { TurnDeps } from "./engine";
import { sendTaskNotice } from "./helpers";
import { jobToken } from "./job-token";
import { resumeIfWaiting } from "./workflow-runs";

export const jobEventBody = z.discriminatedUnion("event", [
	z.object({
		event: z.literal("process/exited"),
		params: events["process/exited"],
	}),
	z.object({
		event: z.literal("process/matched"),
		params: events["process/matched"],
	}),
]);

export type JobEvent = z.infer<typeof jobEventBody>;

export interface JobEventDeps {
	keys: BoxKeys;
	/** Resumes the job's watcher with the event; no waiting run is not an error. */
	resumeJob?: (token: string, event: JobEvent) => Promise<void>;
	now?: () => Date;
	/** Sends a monitor's lines as notices; without it a matched line only resumes the watcher. */
	turns?: TurnDeps;
}

const HOUR_MS = 60 * 60_000;

const endedStatus = (
	status: ProcessStatus,
): (typeof chatsJobs.$inferSelect)["status"] =>
	status === "killed" || status === "lost" ? status : "exited";

/** `POST /jobs/:processId/events`: the box runner's report that a background process ended or printed a matching line. */
export async function jobEvent(
	deps: JobEventDeps,
	request: Request,
	processId: string,
): Promise<Response> {
	const { agentId } = await boxDev(deps.keys, request.headers);
	const body = jobEventBody.parse(await request.json().catch(() => null));
	if (body.params.processId !== processId) {
		throw new BoxRequestError(
			400,
			"invalid",
			"The event is for another process",
		);
	}
	const job = and(eq(chatsJobs.agentId, agentId), eq(chatsJobs.id, processId));
	const [found] = await db.select().from(chatsJobs).where(job);
	if (!found) {
		throw new BoxRequestError(404, "not_found", "This Dev has no such job");
	}
	if (body.event === "process/exited") {
		await db
			.update(chatsJobs)
			.set({
				status: endedStatus(body.params.status),
				exitCode: body.params.exitCode,
				...(body.params.status === "timed_out" ? { stopReason: "limit" } : {}),
				endedAt: deps.now?.() ?? new Date(),
			})
			.where(and(job, eq(chatsJobs.status, "running")));
	}
	if (
		body.event === "process/matched" &&
		found.kind === "monitor" &&
		found.status === "running" &&
		deps.turns
	)
		await monitorLines(deps.turns, found, body.params.lines);
	await (deps.resumeJob ?? resumeIfWaiting)(jobToken(agentId, processId), body);
	return new Response(null, { status: 204 });
}

/**
 * A monitor's new lines: a notice in its chat. Past its notices for an hour it
 * is stopped instead, and its watcher sends the notice that says why.
 */
async function monitorLines(
	deps: TurnDeps,
	job: typeof chatsJobs.$inferSelect,
	lines: string[],
) {
	const now = deps.now?.() ?? new Date();
	const hourAgo = new Date(now.getTime() - HOUR_MS);
	const fresh = sql`${chatsJobs.noticesSince} is null or ${chatsJobs.noticesSince} <= ${hourAgo.toISOString()}::timestamptz`;
	const where = and(
		eq(chatsJobs.agentId, job.agentId),
		eq(chatsJobs.id, job.id),
		eq(chatsJobs.status, "running"),
	);
	const [counted] = await db
		.update(chatsJobs)
		.set({
			notices: sql`case when ${fresh} then 1 else ${chatsJobs.notices} + 1 end`,
			noticesSince: sql`case when ${fresh} then ${now.toISOString()}::timestamptz else ${chatsJobs.noticesSince} end`,
		})
		.where(where)
		.returning({ notices: chatsJobs.notices });
	if (!counted) return;
	if (counted.notices <= DEFAULT_COMMAND_LIMITS.monitorPerHour) {
		await sendTaskNotice(
			deps,
			job,
			noticeText(
				{ id: job.id, kind: "monitor" },
				monitorEvent(
					job.description ?? "monitor",
					lines,
					job.sessionId
						? jobLogPath(BOX_JOBS_DIR, job.sessionId, job.id)
						: undefined,
					MAX_MATCHED_LINES,
				),
			),
		);
		return;
	}
	const [stopped] = await db
		.update(chatsJobs)
		.set({ status: "killed", stopReason: "flooded", endedAt: now })
		.where(where)
		.returning({ id: chatsJobs.id });
	if (!stopped || !job.sessionId) return;
	const exec = await execIfUp(deps, job.agentId);
	await exec
		?.processTerminate({ sessionId: job.sessionId, processId: job.id })
		.catch((error: unknown) =>
			console.error(`[chats] monitor ${job.id}: not stopped:`, error),
		);
}
