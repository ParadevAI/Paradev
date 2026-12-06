import * as Sentry from "@sentry/nextjs";
import {
	CLOUD_AGENT_PROMPT_MAX_LENGTH,
	cloudAgentLaunchSchema,
} from "@superset/shared/cloud-agent-launch";
import type { CloudWorkspaceJobMessage } from "@superset/trpc/cloud-workspace-jobs";
import { settleBoot } from "@superset/trpc/cloud-workspace-meter";
import { provisionCloudWorkspace } from "@superset/trpc/cloud-workspace-provision";
import { reapArchivedCloudWorkspace } from "@superset/trpc/cloud-workspace-reap";
import { z } from "zod";
import { verifyQstashRequest } from "@/lib/verifyQstash";

const provisionSchema = z
	.object({
		cloudWorkspaceId: z.string().uuid(),
		/** Absent when the user typed a name, which the row already holds. */
		namingPrompt: z.string().max(CLOUD_AGENT_PROMPT_MAX_LENGTH).optional(),
		launch: cloudAgentLaunchSchema.optional(),
	})
	.strict();

const reapSchema = z
	.object({
		cloudWorkspaceId: z.string().uuid(),
		archivedAt: z.string().datetime(),
		// Reaps queued before the stop stage existed carry no stage.
		stage: z.enum(["stop", "delete"]).default("delete"),
	})
	.strict();

/**
 * A provision failure is already recorded on the row and the sandbox already
 * torn down, so it returns rather than throws: a redelivery would repeat work
 * that deliberately gave up.
 */
const jobs: Record<string, (body: unknown) => Promise<unknown>> = {
	"/api/cloud-workspaces/provision": (body) =>
		provisionCloudWorkspace(provisionSchema.parse(body)),
	"/api/cloud-workspaces/meter": (body) =>
		settleBoot(
			z
				.object({ bootId: z.string().min(1) })
				.strict()
				.parse(body).bootId,
		),
	"/api/cloud-workspaces/reap": (body) =>
		reapArchivedCloudWorkspace(reapSchema.parse(body)),
};

/** Continues the trace of the request that queued the job: boot time is measured from it. */
export function runCloudWorkspaceJob({
	path,
	body,
	trace,
}: CloudWorkspaceJobMessage): Promise<unknown> {
	const run = jobs[path];
	if (!run) throw new Error(`no cloud-workspace job at ${path}`);
	return Sentry.continueTrace(
		{ sentryTrace: trace["sentry-trace"], baggage: trace.baggage },
		() => run(body),
	);
}

/** Jobs QStash queued before they moved to the Vercel queue. */
export async function receiveQstashJob(
	request: Request,
	path: string,
): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(request, body, path);
	if (rejected) return rejected;
	const outcome = await runCloudWorkspaceJob({
		path,
		body: JSON.parse(body),
		trace: {
			"sentry-trace": request.headers.get("sentry-trace") ?? undefined,
			baggage: request.headers.get("baggage") ?? undefined,
		},
	});
	return Response.json({ ok: true, outcome });
}
