import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots } from "@superset/db/schema";
import { and, desc, eq, gt, isNotNull, lt, or } from "drizzle-orm";
import { type ControlScope, controlTags } from "../../lib/control-log";
import { providerAnswer } from "../../lib/sandbox";

const ALERT_AFTER = 3;

export class WakeReadinessError extends Error {
	constructor(
		cause: Error,
		readonly retryable: boolean,
	) {
		super(cause.message, { cause });
	}
}

function isStartupFailure(error: unknown): error is Error {
	if (!(error instanceof Error)) return false;
	const status = providerAnswer(error)?.status;
	return (
		(status === 500 &&
			error.message.endsWith("Sandbox failed to become ready.")) ||
		(status === 410 &&
			error.message.endsWith(
				"Sandbox has failed due to an internal error and is no longer available",
			))
	);
}

async function failedWakes(workspaceId: string, failedBootId?: string) {
	const now = Date.now();
	const boots = await db.query.cloudWorkspaceBoots.findMany({
		columns: {
			id: true,
			vercelSessionId: true,
			origin: true,
			endReason: true,
			stoppedAt: true,
		},
		where: and(
			eq(cloudWorkspaceBoots.cloudWorkspaceId, workspaceId),
			gt(cloudWorkspaceBoots.startedAt, new Date(now - 24 * 60 * 60_000)),
			or(
				failedBootId ? eq(cloudWorkspaceBoots.id, failedBootId) : undefined,
				isNotNull(cloudWorkspaceBoots.vercelSessionId),
				isNotNull(cloudWorkspaceBoots.stoppedAt),
				lt(cloudWorkspaceBoots.startedAt, new Date(now - 60_000)),
			),
		),
		orderBy: [
			desc(cloudWorkspaceBoots.startedAt),
			desc(cloudWorkspaceBoots.id),
		],
		limit: ALERT_AFTER,
	});
	return boots.length >= ALERT_AFTER &&
		boots.every(
			(boot) =>
				boot.origin === "wake" &&
				boot.vercelSessionId === null &&
				(boot.id === failedBootId ||
					boot.endReason === "released" ||
					(boot.endReason === null && boot.stoppedAt === null)),
		)
		? boots
		: null;
}

export async function hasRepeatedWakeFailures(workspaceId: string) {
	return Boolean(await failedWakes(workspaceId));
}

export async function classifyWakeFailure(scope: ControlScope, error: unknown) {
	if (!isStartupFailure(error)) return error;
	const failures = scope.bootId
		? await failedWakes(scope.cloudWorkspaceId, scope.bootId)
		: null;
	if (failures && failures[0]?.id === scope.bootId) {
		Sentry.captureMessage(
			"Cloud workspace repeatedly failed to attach a session",
			{
				level: "error",
				tags: controlTags(scope),
				extra: { bootIds: failures.map((boot) => boot.id) },
			},
		);
	}
	return scope.caller === "automation.dispatch"
		? new WakeReadinessError(error, !failures)
		: error;
}
