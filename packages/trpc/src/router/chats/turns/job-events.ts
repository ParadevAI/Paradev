import { db } from "@superset/db/client";
import { chatsJobs } from "@superset/db/schema";
import { events, type ProcessStatus } from "@superset/exec-server/protocol";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { BoxRequestError, boxDev } from "./box-auth";
import type { BoxKeys } from "./box-tokens";
import { resumeIfWaiting } from "./workflow-runs";

/** The hook a job's watcher waits on. */
export const jobToken = (agentId: string, jobId: string) =>
	`chats-job:${agentId}:${jobId}`;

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
}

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
	const [found] = await db
		.select({ id: chatsJobs.id })
		.from(chatsJobs)
		.where(job);
	if (!found) {
		throw new BoxRequestError(404, "not_found", "This Dev has no such job");
	}
	if (body.event === "process/exited") {
		await db
			.update(chatsJobs)
			.set({
				status: endedStatus(body.params.status),
				exitCode: body.params.exitCode,
				endedAt: deps.now?.() ?? new Date(),
			})
			.where(and(job, eq(chatsJobs.status, "running")));
	}
	await (deps.resumeJob ?? resumeIfWaiting)(jobToken(agentId, processId), body);
	return new Response(null, { status: 204 });
}
