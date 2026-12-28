import * as Sentry from "@sentry/nextjs";
import {
	CLOUD_AGENT_PROMPT_MAX_LENGTH,
	cloudAgentLaunchSchema,
} from "@superset/shared/cloud-agent-launch";
import { provisionCloudWorkspace } from "@superset/trpc/cloud-workspace-provision";
import { z } from "zod";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const payloadSchema = z
	.object({
		cloudWorkspaceId: z.string().uuid(),
		providerSandboxId: z.string().optional(),
		/** Absent when the user typed a name, which the row already holds. */
		namingPrompt: z.string().max(CLOUD_AGENT_PROMPT_MAX_LENGTH).optional(),
		launch: cloudAgentLaunchSchema.optional(),
	})
	.strict();

/**
 * The backstop for a provision that `cloudWorkspace.create` ran in its own
 * request: a row still `provisioning` when this arrives lost that run.
 */
export async function POST(request: Request): Promise<Response> {
	const body = await request.text();
	const rejected = await verifyQstashRequest(
		request,
		body,
		"/api/cloud-workspaces/provision",
	);
	if (rejected) return rejected;

	const parsed = payloadSchema.safeParse(JSON.parse(body));
	if (!parsed.success) {
		console.error("[cloud-workspaces/provision] invalid payload", parsed.error);
		return Response.json({ error: "Invalid payload" }, { status: 400 });
	}

	// A failure here is already recorded on the row and the sandbox already
	// torn down, so answering 200 is right: a redelivery would repeat work that
	// deliberately gave up. QStash's retries are for the deliveries that never
	// reach this line.
	// The start that queued this job forwarded its trace through QStash.
	const outcome = await Sentry.continueTrace(
		{
			sentryTrace: request.headers.get("sentry-trace") ?? undefined,
			baggage: request.headers.get("baggage") ?? undefined,
		},
		() => provisionCloudWorkspace(parsed.data),
	);
	return Response.json({ ok: true, outcome });
}
