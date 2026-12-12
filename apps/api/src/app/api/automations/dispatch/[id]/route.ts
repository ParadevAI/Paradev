import * as Sentry from "@sentry/nextjs";
import { db } from "@superset/db/client";
import { automations } from "@superset/db/schema";
import { dispatchAutomation } from "@superset/trpc/automation-dispatch";
import { Client } from "@upstash/qstash";
import { eq } from "drizzle-orm";
import { env } from "@/env";
import { retryCloudNotReady } from "@/lib/automations/retryCloudNotReady";
import { verifyQstashRequest } from "@/lib/verifyQstash";
import { runPayloadSchema } from "../../runPayloadSchema";

const qstash = new Client({ token: env.QSTASH_TOKEN, baseUrl: env.QSTASH_URL });

export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ id: string }> },
): Promise<Response> {
	const body = await request.text();
	const { id } = await params;
	const rejected = await verifyQstashRequest(
		request,
		body,
		`/api/automations/dispatch/${id}`,
	);
	if (rejected) return rejected;

	const parsed = runPayloadSchema.safeParse(JSON.parse(body));
	if (!parsed.success) {
		console.error("[automations/dispatch] invalid payload", parsed.error);
		return Response.json({ error: "Invalid payload" }, { status: 400 });
	}

	const [automation] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, parsed.data.automationId))
		.limit(1);

	if (!automation) {
		return Response.json({ ok: true, skipped: "deleted" });
	}
	if (automation.archivedAt) {
		return Response.json({ ok: true, skipped: "archived" });
	}
	if (!automation.enabled) {
		return Response.json({ ok: true, skipped: "disabled" });
	}

	const relayUrl = env.RELAY_URL;
	const retry = parsed.data.retry ?? false;
	const outcome = await dispatchAutomation(
		"scheduledFor" in parsed.data
			? {
					automation,
					relayUrl,
					retry,
					scheduledFor: new Date(parsed.data.scheduledFor),
					triggerId: parsed.data.triggerId,
				}
			: {
					automation,
					relayUrl,
					retry,
					trigger: {
						triggerId: parsed.data.triggerId,
						eventId: parsed.data.eventId,
					},
				},
	);
	await retryCloudNotReady({
		payload: parsed.data,
		outcome,
		publish: (message) => qstash.publishJSON(message),
	}).catch((error) => {
		console.error(
			`[automations/dispatch] could not queue a retry for ${id}`,
			error,
		);
		Sentry.captureException(error, {
			tags: { feature: "automations" },
			extra: {
				...parsed.data,
				runId: "runId" in outcome ? outcome.runId : null,
			},
		});
	});

	return Response.json({ ok: true, outcome });
}
