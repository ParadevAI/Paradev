import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots } from "@superset/db/schema";
import { and, desc, eq, gt } from "drizzle-orm";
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

export async function classifyWakeFailure(scope: ControlScope, error: unknown) {
	if (!isStartupFailure(error)) return error;
	if (!scope.bootId) {
		return scope.caller === "automation.dispatch"
			? new WakeReadinessError(error, true)
			: error;
	}
	const boots = await db.query.cloudWorkspaceBoots.findMany({
		columns: { id: true, endReason: true, vercelSessionId: true, origin: true },
		where: and(
			eq(cloudWorkspaceBoots.cloudWorkspaceId, scope.cloudWorkspaceId),
			gt(
				cloudWorkspaceBoots.startedAt,
				new Date(Date.now() - 24 * 60 * 60_000),
			),
		),
		orderBy: desc(cloudWorkspaceBoots.startedAt),
		limit: ALERT_AFTER + 1,
	});
	const streak = boots.findIndex(
		(boot) =>
			boot.origin !== "wake" ||
			boot.endReason !== "released" ||
			boot.vercelSessionId !== null,
	);
	const failures = streak === -1 ? boots.length : streak;
	if (failures === ALERT_AFTER && boots[0]?.id === scope.bootId) {
		Sentry.captureMessage(
			"Cloud workspace repeatedly failed to attach a session",
			{
				level: "error",
				tags: controlTags(scope),
				extra: { bootIds: boots.slice(0, failures).map((boot) => boot.id) },
			},
		);
	}
	return scope.caller === "automation.dispatch"
		? new WakeReadinessError(error, failures < ALERT_AFTER)
		: error;
}
