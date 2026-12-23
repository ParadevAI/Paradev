import { db } from "@superset/db/client";
import { chatsJobs } from "@superset/db/schema";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { BoxRequestError, boxDev } from "./box-auth";
import { boxClientIfUp } from "./box-exec";
import type { BoxKeys } from "./box-tokens";
import type { TurnDeps } from "./engine";
import { jobToken } from "./job-token";
import { resumeIfWaiting } from "./workflow-runs";

/** What a job's watcher reports. It carries no facts: the API asks the box what happened. */
export const jobEventBody = z.object({ event: z.enum(["exited", "matched"]) });

export type JobEvent = z.infer<typeof jobEventBody>;

export interface JobEventDeps {
	keys: BoxKeys;
	/** Resumes the job's watcher; no waiting run is not an error. */
	resumeJob?: (token: string, event: JobEvent) => Promise<void>;
	/** Reaches the Dev's box to confirm the event. Without it, an event changes nothing. */
	turns?: TurnDeps;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `POST /jobs/:jobId/events`: a job's watcher says the job ended or printed
 * matching lines. Anything in the box can send this, so the event is only a
 * cue: the API asks the box with the status script, and wakes the job's watch
 * only when the box shows the job ended or has lines not taken. The watch then
 * records what the box says. An event the box does not bear out changes nothing.
 */
export async function jobEvent(
	deps: JobEventDeps,
	request: Request,
	jobId: string,
): Promise<Response> {
	const { agentId } = await boxDev(deps.keys, request.headers);
	const body = jobEventBody.parse(await request.json().catch(() => null));
	const [found] = UUID.test(jobId)
		? await db
				.select()
				.from(chatsJobs)
				.where(and(eq(chatsJobs.id, jobId), eq(chatsJobs.agentId, agentId)))
		: [];
	if (!found) {
		throw new BoxRequestError(404, "not_found", "This Dev has no such job");
	}
	const { sessionId } = found;
	if (found.status !== "running" || !sessionId || !deps.turns)
		return new Response(null, { status: 204 });
	const box = await boxClientIfUp(deps.turns, agentId);
	if (!box) return new Response(null, { status: 204 });
	const report = await box.jobStatus({ sessionId, jobId });
	if (report?.status === "running" && report.pending === 0)
		return new Response(null, { status: 204 });
	await (deps.resumeJob ?? resumeIfWaiting)(jobToken(agentId, jobId), body);
	return new Response(null, { status: 204 });
}
