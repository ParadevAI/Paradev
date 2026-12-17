import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { and, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { logControl } from "../../lib/control-log";
import { nudge } from "../../lib/realtime";
import {
	type ActiveWorkspaceSandbox,
	describeSandbox,
	idleStopAt,
	listActiveWorkspaceSandboxes,
	SandboxUnavailableError,
	stopIdleSandbox,
} from "../../lib/sandbox";
import { publishCloudWorkspaceJob } from "./jobs";
import { queueSettleWorkspace, reconcileCloudWorkspaceUsage } from "./meter";
import {
	bootsToEnd,
	keepUpdatedAt,
	recordBoxStopped,
	recordSandboxAsleep,
	recordStopSeen,
	reportSleepWriteFailure,
} from "./sandbox-sleep";

const WATCH_AFTER_IDLE_STOP_MS = 5_000;
// Past this a session still starting is left to the reconcile.
const MAX_STARTING_WAIT_MS = 2 * 60 * 1000;
// The meter adopts only boxes this listing returns: keep it at least its ADOPT_LOOKBACK_MS.
const LISTING_LOOKBACK_MS = 2 * 60 * 60 * 1000;

export interface WatchSandboxExpiryInput {
	cloudWorkspaceId: string;
}

/**
 * For a box we know runs `sessionId` until `expiresAt`. A new session starts
 * the expiry watch; an extension only moves the expiry, and the watch follows
 * it. A report for a session already recorded asleep is stale: Vercel never
 * resumes a session, it starts a new one. With `box`, it records only while
 * the row names that box, and returns false when the row names another.
 */
export async function recordSandboxAwake(
	cloudWorkspaceId: string,
	session: { expiresAt: Date; sessionId: string | null },
	box?: string,
): Promise<boolean> {
	return markAwake(cloudWorkspaceId, session, box).catch((error) => {
		reportSleepWriteFailure(cloudWorkspaceId, error);
		return true;
	});
}

async function markAwake(
	cloudWorkspaceId: string,
	{ expiresAt, sessionId }: { expiresAt: Date; sessionId: string | null },
	box?: string,
): Promise<boolean> {
	const namesBox = box ? eq(cloudWorkspaces.providerSandboxId, box) : undefined;
	const newSession = sql`${cloudWorkspaces.sandboxSessionId} is distinct from ${sessionId}`;
	const [woke] = await db
		.update(cloudWorkspaces)
		.set({
			status: "awake",
			sandboxExpiresAt: expiresAt,
			sandboxSessionId: sessionId,
			...keepUpdatedAt,
		})
		.where(
			and(
				eq(cloudWorkspaces.id, cloudWorkspaceId),
				namesBox,
				or(
					and(eq(cloudWorkspaces.status, "asleep"), newSession),
					and(
						eq(cloudWorkspaces.status, "awake"),
						or(
							newSession,
							isNull(cloudWorkspaces.sandboxExpiresAt),
							lte(cloudWorkspaces.sandboxExpiresAt, sql`now()`),
						),
					),
				),
			),
		)
		.returning({ organizationId: cloudWorkspaces.organizationId });
	if (!woke) {
		if (box) {
			const [named] = await db
				.select({ box: cloudWorkspaces.providerSandboxId })
				.from(cloudWorkspaces)
				.where(eq(cloudWorkspaces.id, cloudWorkspaceId));
			if (named && named.box !== box) return false;
		}
		await db
			.update(cloudWorkspaces)
			.set({ sandboxExpiresAt: expiresAt, ...keepUpdatedAt })
			.where(
				and(
					eq(cloudWorkspaces.id, cloudWorkspaceId),
					namesBox,
					eq(cloudWorkspaces.status, "awake"),
					sessionId === null
						? undefined
						: eq(cloudWorkspaces.sandboxSessionId, sessionId),
					lt(cloudWorkspaces.sandboxExpiresAt, expiresAt),
				),
			);
		return true;
	}
	nudge(woke.organizationId, "cloud_workspaces");
	logControl("workspace.awake", {
		cloudWorkspaceId,
		organizationId: woke.organizationId,
	});
	await queueWatch(cloudWorkspaceId, expiresAt);
	return true;
}

function queueWatch(cloudWorkspaceId: string, expiresAt: Date): Promise<void> {
	return publishWatch(
		cloudWorkspaceId,
		idleStopAt(expiresAt).getTime() - Date.now() + WATCH_AFTER_IDLE_STOP_MS,
		`${cloudWorkspaceId}-${expiresAt.getTime()}`,
	);
}

/**
 * The asleep record of an idle stop loses to a wake that resumed the box, and
 * that wake can fail before it records: one more watch then finds the box,
 * and watches again while its session is still starting.
 */
function queueConfirmWatch(cloudWorkspaceId: string): Promise<void> {
	return publishWatch(
		cloudWorkspaceId,
		WATCH_AFTER_IDLE_STOP_MS,
		`${cloudWorkspaceId}-confirm-${Date.now()}`,
	);
}

function publishWatch(
	cloudWorkspaceId: string,
	delayMs: number,
	deduplicationId: string,
): Promise<void> {
	return publishCloudWorkspaceJob<WatchSandboxExpiryInput>({
		path: "/api/cloud-workspaces/sandbox-expiry",
		body: { cloudWorkspaceId },
		delaySeconds: Math.max(1, Math.ceil(delayMs / 1000)),
		deduplicationId,
		runLocally: watchSandboxExpiry,
	}).catch((error) =>
		console.error(
			`[cloud-workspace] could not queue the expiry watch for ${cloudWorkspaceId}`,
			error,
		),
	);
}

/**
 * Runs just after a box's idle stop, a little before Vercel's timeout. An
 * extension since then moved it, so the watch follows it; a box still running
 * past it is checkpointed and stopped here; a provider read confirms the stop
 * before clients and the meter are told.
 */
export async function watchSandboxExpiry({
	cloudWorkspaceId,
}: WatchSandboxExpiryInput): Promise<"rewatched" | "asleep" | "skipped"> {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, cloudWorkspaceId),
		columns: {
			organizationId: true,
			providerSandboxId: true,
			sandboxExpiresAt: true,
			sandboxSessionId: true,
		},
	});
	if (!row?.sandboxExpiresAt) return "skipped";
	if (idleStopAt(row.sandboxExpiresAt).getTime() > Date.now()) {
		await queueWatch(cloudWorkspaceId, row.sandboxExpiresAt);
		return "rewatched";
	}
	const scope = { cloudWorkspaceId, organizationId: row.organizationId };
	const read = () =>
		describeSandbox(row.providerSandboxId).catch((error) => {
			if (error instanceof SandboxUnavailableError) return null;
			throw error;
		});
	let live = await read();
	if (live?.expiresAt && idleStopAt(live.expiresAt).getTime() <= Date.now()) {
		const bootIds = await bootsToEnd(cloudWorkspaceId);
		const stopped = await stopIdleSandbox(row.providerSandboxId);
		if (stopped) {
			await recordBoxStopped(
				scope,
				{ ...stopped, reason: "idle", bootIds, box: row.providerSandboxId },
				{ sent: true },
			);
			await queueSettleWorkspace(cloudWorkspaceId);
			await queueConfirmWatch(cloudWorkspaceId);
			return "asleep";
		}
		live = await read();
	}
	if (live?.expiresAt && idleStopAt(live.expiresAt).getTime() > Date.now()) {
		const session = { expiresAt: live.expiresAt, sessionId: live.sessionId };
		await recordSandboxAwake(cloudWorkspaceId, session);
		await queueWatch(cloudWorkspaceId, live.expiresAt);
		return "rewatched";
	}
	if (live?.starting) {
		const waited = Date.now() - row.sandboxExpiresAt.getTime();
		if (waited > MAX_STARTING_WAIT_MS) return "skipped";
		await queueConfirmWatch(cloudWorkspaceId);
		return "rewatched";
	}
	if (live?.running) {
		throw new Error(
			`${row.providerSandboxId} is still running past its idle stop`,
		);
	}
	const sessionId = live?.sessionId ?? row.sandboxSessionId;
	if (live) {
		await recordBoxStopped(scope, { sessionId, reason: "idle" });
	} else {
		await recordSandboxAsleep(cloudWorkspaceId, { sessionId });
	}
	await queueSettleWorkspace(cloudWorkspaceId);
	return "asleep";
}

/**
 * Corrects sleep state from the provider for boxes whose state changed
 * recently: a stop we did not cause (a crash, an abort) is seen only here.
 * Re-queuing the watch for every awake box replaces one that was lost.
 */
export async function syncSandboxExpiries(
	sandboxes: ActiveWorkspaceSandbox[],
): Promise<void> {
	if (sandboxes.length === 0) return;
	const liveByName = new Map(sandboxes.map((box) => [box.name, box]));
	const rows = await db
		.select({
			id: cloudWorkspaces.id,
			organizationId: cloudWorkspaces.organizationId,
			providerSandboxId: cloudWorkspaces.providerSandboxId,
			sandboxExpiresAt: cloudWorkspaces.sandboxExpiresAt,
		})
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.provider, "vercel"),
				inArray(cloudWorkspaces.providerSandboxId, [...liveByName.keys()]),
			),
		);
	const now = Date.now();
	for (const row of rows) {
		const listed = liveByName.get(row.providerSandboxId);
		if (!listed) continue;
		const { expiresAt, sessionId, starting } = listed;
		if (expiresAt && expiresAt.getTime() > now) {
			await recordSandboxAwake(row.id, { expiresAt, sessionId });
			await queueWatch(row.id, expiresAt);
		} else if (sessionId && !starting) {
			await recordStopSeen(row, { sessionId });
		}
	}
}

/** The 30-minute reconcile: sleep state on every stack, then the meter where billing runs. */
export async function reconcileCloudWorkspaces() {
	const active = await listActiveWorkspaceSandboxes(
		Date.now() - LISTING_LOOKBACK_MS,
	).catch((error) => {
		Sentry.captureException(error);
		return null;
	});
	if (active) {
		await syncSandboxExpiries(active).catch((error) =>
			Sentry.captureException(error),
		);
	}
	return reconcileCloudWorkspaceUsage({ active });
}
