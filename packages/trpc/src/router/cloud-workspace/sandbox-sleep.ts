import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import type { CloudWorkspaceBootEndReason } from "@superset/db/enums";
import {
	type CloudWorkspaceBootPhase,
	cloudWorkspaceBoots,
	cloudWorkspaces,
} from "@superset/db/schema";
import {
	and,
	eq,
	gt,
	inArray,
	isNull,
	ne,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import {
	type ControlScope,
	controlTags,
	logControl,
} from "../../lib/control-log";
import { nudge } from "../../lib/realtime";
import { apiPhases, recordBootSpans } from "../../lib/sandbox";

/** Sleep writes must not count as an edit: `updatedAt` orders and dates rows. */
export const keepUpdatedAt = { updatedAt: sql`${cloudWorkspaces.updatedAt}` };

/**
 * Sleep state follows a start, stop or extension that already happened, and
 * the reconcile corrects a missed write; failing that operation over it would
 * be worse (a provision would tear down the box it just made).
 */
export function reportSleepWriteFailure(
	cloudWorkspaceId: string,
	error: unknown,
): void {
	console.error(
		`[cloud-workspace] could not record sleep state of ${cloudWorkspaceId}`,
		error,
	);
	Sentry.captureException(error, {
		tags: { "cloud_workspace.id": cloudWorkspaceId },
	});
}

/**
 * The row still records the session that stopped. A wake between the stop
 * and this write recorded its own, newer session, and asleep would then mark
 * a running box. A null session id means the box has none left to compare.
 */
export function stillStoppedSession(sessionId: string | null): SQL | undefined {
	if (sessionId === null) return undefined;
	return or(
		isNull(cloudWorkspaces.sandboxSessionId),
		eq(cloudWorkspaces.sandboxSessionId, sessionId),
	);
}

/**
 * Why the box stopped, on the boots the caller read before its stop
 * (`bootIds`), else on the boot of `sessionId` (any open boot when null).
 * A stop takes seconds and its reason comes after it: by then a wake's settle
 * may have closed that boot as `unknown`. The caller that `sent` the stop
 * replaces that; one that found the box stopped does not. A boot with no
 * session yet takes it only when no boot has this session. The first
 * stop site to write wins; at close the meter keeps it, unless Vercel marked
 * the session failed or aborted, which is `crashed`.
 */
const openWithNoReason = and(
	isNull(cloudWorkspaceBoots.stoppedAt),
	isNull(cloudWorkspaceBoots.endReason),
);

/**
 * The boots a stop ends, read before the stop is sent. A wake that finds the
 * box stopping makes a new boot, and the stop's reason must not land on it.
 */
export async function bootsToEnd(
	cloudWorkspaceId: string,
): Promise<string[] | null> {
	return db
		.select({ id: cloudWorkspaceBoots.id })
		.from(cloudWorkspaceBoots)
		.where(
			and(
				eq(cloudWorkspaceBoots.cloudWorkspaceId, cloudWorkspaceId),
				isNull(cloudWorkspaceBoots.stoppedAt),
			),
		)
		.then(
			(rows) => rows.map((row) => row.id),
			(error) => {
				Sentry.captureException(error, {
					tags: { "cloud_workspace.id": cloudWorkspaceId },
				});
				return null;
			},
		);
}

export async function recordBootEnd(
	scope: ControlScope,
	{
		sessionId,
		reason,
		bootIds = null,
	}: {
		sessionId: string | null;
		reason: CloudWorkspaceBootEndReason;
		bootIds?: string[] | null;
	},
	{ sent = false }: { sent?: boolean } = {},
): Promise<void> {
	if (bootIds?.length === 0) return;
	const stopped = await db
		.update(cloudWorkspaceBoots)
		.set({ endReason: reason })
		.where(
			and(
				eq(cloudWorkspaceBoots.cloudWorkspaceId, scope.cloudWorkspaceId),
				bootIds
					? and(
							inArray(cloudWorkspaceBoots.id, bootIds),
							or(
								isNull(cloudWorkspaceBoots.endReason),
								sent ? eq(cloudWorkspaceBoots.endReason, "unknown") : undefined,
							),
						)
					: sessionId === null
						? openWithNoReason
						: or(
								and(
									eq(cloudWorkspaceBoots.vercelSessionId, sessionId),
									or(
										isNull(cloudWorkspaceBoots.endReason),
										sent
											? eq(cloudWorkspaceBoots.endReason, "unknown")
											: undefined,
									),
								),
								and(
									isNull(cloudWorkspaceBoots.vercelSessionId),
									openWithNoReason,
									sql`not exists (select 1 from ${cloudWorkspaceBoots} as other where other.cloud_workspace_id = ${scope.cloudWorkspaceId} and other.vercel_session_id = ${sessionId})`,
								),
							),
			),
		)
		.returning({
			id: cloudWorkspaceBoots.id,
			startedAt: cloudWorkspaceBoots.startedAt,
		})
		.catch((error) => {
			Sentry.captureException(error, { tags: controlTags(scope) });
			return [];
		});
	for (const boot of stopped) {
		logControl(
			"boot.stopped",
			{ ...scope, bootId: boot.id },
			{
				"end.reason": reason,
				"boot.age_ms": Date.now() - boot.startedAt.getTime(),
			},
		);
	}
}

const MAX_BOOT_PHASES = 64;

/** A pathological boot log keeps its first phases and its last, the one the host answered after. */
function boundedPhases(
	phases: CloudWorkspaceBootPhase[],
): CloudWorkspaceBootPhase[] {
	if (phases.length <= MAX_BOOT_PHASES) return phases;
	return [...phases.slice(0, MAX_BOOT_PHASES - 1), ...phases.slice(-1)];
}

/**
 * Once host-service answered: the box's boot as spans under `transaction`, and
 * on the boot row the transaction's steps, then the box's. A failure here is
 * reported and the provision or wake goes on.
 */
export async function recordBootTrace(
	scope: ControlScope,
	transaction: Sentry.Span,
	boxPhases: CloudWorkspaceBootPhase[],
): Promise<void> {
	try {
		recordBootSpans(boxPhases);
	} catch (error) {
		console.error(
			`[cloud-workspace] could not trace the boot of ${scope.cloudWorkspaceId}`,
			error,
		);
	}
	const { bootId } = scope;
	if (!bootId) return;
	try {
		await db
			.update(cloudWorkspaceBoots)
			.set({
				phases: boundedPhases([...apiPhases(transaction), ...boxPhases]),
			})
			.where(eq(cloudWorkspaceBoots.id, bootId));
	} catch (error) {
		Sentry.captureException(error, { tags: controlTags(scope) });
	}
}

/**
 * After a stop we caused: why it stopped, then the asleep record. The reason
 * goes first so the reconcile, which labels an expired stop idle, cannot get
 * there before it.
 */
export async function recordBoxStopped(
	scope: ControlScope,
	stopped: {
		sessionId: string | null;
		reason: CloudWorkspaceBootEndReason;
		bootIds?: string[] | null;
		box?: string;
	},
	options: { sent?: boolean } = {},
): Promise<void> {
	await recordBootEnd(scope, stopped, options);
	await recordSandboxAsleep(scope.cloudWorkspaceId, {
		...stopped,
		bootId: scope.bootId,
	});
}

/**
 * A stop seen in a provider read, not caused here. Past the recorded expiry it
 * is the timeout the expiry watch would have labelled idle. After one of our
 * own stops the recorded expiry is always past (the asleep write sets it to
 * now), so that boot's reason is right only because `recordBoxStopped` wrote
 * it first, and the first write wins.
 */
export async function recordStopSeen(
	row: {
		id: string;
		organizationId: string;
		sandboxExpiresAt: Date | null;
	},
	{ sessionId }: { sessionId: string | null },
): Promise<void> {
	if (row.sandboxExpiresAt && row.sandboxExpiresAt.getTime() <= Date.now()) {
		await recordBoxStopped(
			{ cloudWorkspaceId: row.id, organizationId: row.organizationId },
			{ sessionId, reason: "idle" },
		);
		return;
	}
	await recordSandboxAsleep(row.id, { sessionId });
}

/**
 * `sessionId` is the session the caller saw stopped, read before or at the
 * stop. `box` is the box it stopped: a wake that moved the row to a new box
 * meanwhile keeps the row awake.
 */
export async function recordSandboxAsleep(
	cloudWorkspaceId: string,
	stopped: {
		sessionId: string | null;
		bootId?: string | null;
		reason?: CloudWorkspaceBootEndReason;
		box?: string;
	},
): Promise<void> {
	await markAsleep(cloudWorkspaceId, stopped).catch((error) =>
		reportSleepWriteFailure(cloudWorkspaceId, error),
	);
}

async function markAsleep(
	cloudWorkspaceId: string,
	{ sessionId, bootId, reason, box }: Parameters<typeof recordSandboxAsleep>[1],
): Promise<void> {
	const sameBox = box ? eq(cloudWorkspaces.providerSandboxId, box) : undefined;
	const recorded = {
		sandboxExpiresAt: sql`now()`,
		...(sessionId ? { sandboxSessionId: sessionId } : {}),
		...keepUpdatedAt,
	};
	const [slept] = await db
		.update(cloudWorkspaces)
		.set({ status: "asleep", ...recorded })
		.where(
			and(
				eq(cloudWorkspaces.id, cloudWorkspaceId),
				eq(cloudWorkspaces.status, "awake"),
				stillStoppedSession(sessionId),
				sameBox,
			),
		)
		.returning({ organizationId: cloudWorkspaces.organizationId });
	if (slept) {
		nudge(slept.organizationId, "cloud_workspaces");
		logControl(
			"workspace.asleep",
			{ cloudWorkspaceId, organizationId: slept.organizationId, bootId },
			reason ? { "end.reason": reason } : {},
		);
		return;
	}
	await db
		.update(cloudWorkspaces)
		.set(recorded)
		.where(
			and(
				eq(cloudWorkspaces.id, cloudWorkspaceId),
				ne(cloudWorkspaces.status, "awake"),
				stillStoppedSession(sessionId),
				sameBox,
				or(
					isNull(cloudWorkspaces.sandboxExpiresAt),
					gt(cloudWorkspaces.sandboxExpiresAt, sql`now()`),
				),
			),
		);
}
