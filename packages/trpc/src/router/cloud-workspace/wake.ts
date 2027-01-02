import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots, cloudWorkspaces } from "@superset/db/schema";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import {
	CLOUD_WORKSPACE_BOOTED_ATTRIBUTE,
	CLOUD_WORKSPACE_WAKE_TRANSACTION,
} from "@superset/shared/constants";
import { waitUntil } from "@vercel/functions";
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
	type ControlScope,
	controlTags,
	logControl,
} from "../../lib/control-log";
import {
	agentsToRestart,
	bootBeganSince,
	bootPhases,
	buildSandboxClaim,
	CloudWorkspaceNotStartedError,
	deleteSandbox,
	describeSandbox,
	providerAnswer,
	provisionOnDrive,
	SandboxCrashedError,
	SandboxNotReadyError,
	SandboxUnavailableError,
	scheduleRulesRefresh,
	stopAndSnapshot,
	stopSandbox,
	systemClock,
	WAKE_READY_DEADLINE_MS,
	wakeSandbox,
} from "../../lib/sandbox";
import {
	AFTER_STOP_BURST,
	admitBurst,
	isBurstRefusal,
	WAKE_BURST,
} from "./burst-limit";
import {
	attachBootSession,
	authorizeBoot,
	boxFor,
	queueSettleWorkspace,
	releaseBoot,
	settleWorkspaceNow,
} from "./meter";
import { nextSandboxNameFor } from "./provision";
import { markAwake, queueConfirmWatch } from "./sandbox-expiry";
import {
	recordBootEnd,
	recordBootTrace,
	recordBoxStopped,
} from "./sandbox-sleep";
import { classifyWakeFailure } from "./wake-readiness";

type CloudWorkspaceRow = typeof cloudWorkspaces.$inferSelect;

export interface WokenCloudWorkspace {
	hostTarget: string;
	/** Agents whose sign-in kind changed since the box booted; only a restart hands it to them. */
	agentsToRestart: string[];
	/** For desktops from before agentsToRestart. */
	agentCredentialsChanged: boolean;
}

export type WakeCaller =
	| "cloudWorkspace.access"
	| "cloudWorkspace.applySignIns"
	| "cloudWorkspace.generateDescription"
	| "cloudWorkspace.restart"
	| "cloudWorkspace.setMachineSize"
	| "cloudWorkspace.sleep"
	| "environment.promote"
	| "agent.turn"
	| "automation.dispatch"
	| "chatMove.workspaceHost";

/** Extends a running box, or replaces a stopped one on its drive, and records its current address. */
export async function wakeCloudWorkspace(
	row: CloudWorkspaceRow,
	options: { caller: WakeCaller; afterOwnStop?: boolean },
): Promise<WokenCloudWorkspace>;
/** Hands the current sign-ins to a running box; null when the box is stopped. */
export async function wakeCloudWorkspace(
	row: CloudWorkspaceRow,
	options: { caller: WakeCaller; adoptSignIns: true },
): Promise<WokenCloudWorkspace | null>;
export async function wakeCloudWorkspace(
	row: CloudWorkspaceRow,
	options: {
		caller: WakeCaller;
		adoptSignIns?: boolean;
		afterOwnStop?: boolean;
	},
): Promise<WokenCloudWorkspace | null> {
	try {
		return await Sentry.startSpan(
			{
				name: CLOUD_WORKSPACE_WAKE_TRANSACTION,
				op: "function",
				forceTransaction: true,
				attributes: { "cloud_workspace.id": row.id },
			},
			async (span) => {
				const current = options.adoptSignIns
					? row
					: await joinBootUnderWay(row);
				const result = await wake(current, options, span).catch(
					async (error) => {
						if (!(error instanceof HeldBackError)) throw error;
						return wake(
							await joinBootUnderWay(current, { readAgain: true }),
							{ ...options, admitted: true },
							span,
						);
					},
				);
				if (!result) return null;
				const { booted, rebooted, ...woken } = result;
				span.setAttributes({
					"cloud_workspace.resumed": booted,
					[CLOUD_WORKSPACE_BOOTED_ATTRIBUTE]: rebooted,
				});
				return woken;
			},
		);
	} finally {
		waitUntil(Sentry.flush(2_000).catch(() => false));
	}
}

export function wakeFailureFields(
	error: unknown,
): Record<string, string | number> {
	if (error instanceof SandboxNotReadyError) {
		return {
			"failure.reason": "host_not_ready",
			...(error.lastPhase ? { "failure.last_phase": error.lastPhase } : {}),
		};
	}
	const answer = providerAnswer(error);
	if (answer) {
		return {
			"failure.reason":
				answer.status === 429 ? "provider_rate_limited" : "provider_error",
			"failure.status": answer.status,
			...(answer.code ? { "failure.code": answer.code } : {}),
		};
	}
	const { name, code, status } = (error ?? {}) as Record<string, unknown>;
	return {
		"failure.reason": typeof name === "string" ? name : "unknown",
		...(typeof code === "string" ? { "failure.code": code } : {}),
		...(typeof status === "number" ? { "failure.status": status } : {}),
	};
}

/** Another wake can make the box while this one is held back, so it starts again from the row as it is now. */
class HeldBackError extends Error {}

/**
 * A box another wake is making for this row: its boot is open and has no session yet.
 * A wake waits for that box instead of making its own boot and billing lock.
 */
async function joinBootUnderWay(
	row: CloudWorkspaceRow,
	{ readAgain = false } = {},
): Promise<CloudWorkspaceRow> {
	let joined = readAgain;
	while (await bootUnderWay(row.id)) {
		joined = true;
		await systemClock.sleep(BOOT_UNDER_WAY_POLL_MS);
	}
	if (!joined) return row;
	const [current] = await db
		.select()
		.from(cloudWorkspaces)
		.where(eq(cloudWorkspaces.id, row.id));
	if (!current || !isLiveCloudWorkspaceStatus(current.status)) {
		throw new CloudWorkspaceNotStartedError();
	}
	return current;
}

const BOOT_UNDER_WAY_POLL_MS = 500;
/** Deleting a box drops its session from Vercel's API; the admin cost mirror reads sessions every 10 minutes. */
const COST_MIRROR_READ_MS = 20 * 60 * 1000;
const WINNER_RECORD_MARGIN_MS = 15_000;

/** A session the row held before this wake can be a crashed box's, so only a newer one counts. */
async function awaitOtherWake(
	cloudWorkspaceId: string,
	sessionAtStart: string | null,
	until: number,
): Promise<(WokenCloudWorkspace & { booted: false; rebooted: false }) | null> {
	while (systemClock.now() < until) {
		const [current] = await db
			.select({
				status: cloudWorkspaces.status,
				sandboxSessionId: cloudWorkspaces.sandboxSessionId,
				sandboxUrl: cloudWorkspaces.sandboxUrl,
			})
			.from(cloudWorkspaces)
			.where(eq(cloudWorkspaces.id, cloudWorkspaceId));
		if (
			current?.status === "awake" &&
			current.sandboxSessionId &&
			current.sandboxSessionId !== sessionAtStart &&
			current.sandboxUrl
		) {
			return {
				hostTarget: current.sandboxUrl,
				booted: false,
				rebooted: false,
				agentsToRestart: [],
				agentCredentialsChanged: false,
			};
		}
		if (!current || !isLiveCloudWorkspaceStatus(current.status)) break;
		await systemClock.sleep(BOOT_UNDER_WAY_POLL_MS);
	}
	return null;
}

async function bootUnderWay(
	cloudWorkspaceId: string,
	except: string | null = null,
): Promise<boolean> {
	const [boot] = await db
		.select({ id: cloudWorkspaceBoots.id })
		.from(cloudWorkspaceBoots)
		.where(
			and(
				eq(cloudWorkspaceBoots.cloudWorkspaceId, cloudWorkspaceId),
				isNull(cloudWorkspaceBoots.stoppedAt),
				isNull(cloudWorkspaceBoots.vercelSessionId),
				except ? ne(cloudWorkspaceBoots.id, except) : undefined,
				sql`${cloudWorkspaceBoots.startedAt} > now() - interval '60 seconds'`,
			),
		)
		.limit(1);
	return Boolean(boot);
}

/**
 * `adoptSignIns` marks a running box's sign-ins current without a boot: the
 * caller restarts the one agent that needs them, and the others keep theirs.
 * A stopped box is left for its next wake, which hands them over anyway.
 */
async function wake(
	row: CloudWorkspaceRow,
	{
		adoptSignIns = false,
		afterOwnStop = false,
		admitted = false,
		caller,
	}: {
		caller: WakeCaller;
		adoptSignIns?: boolean;
		afterOwnStop?: boolean;
		admitted?: boolean;
	},
	span: Sentry.Span,
): Promise<
	(WokenCloudWorkspace & { booted: boolean; rebooted: boolean }) | null
> {
	const { claim, environment, agentCredentialDigest, rulesExpireAt } =
		await Sentry.startSpan({ name: "claim", op: "sandbox" }, () =>
			buildSandboxClaim({ row }),
		);
	const scope: ControlScope = {
		cloudWorkspaceId: row.id,
		organizationId: row.organizationId,
		caller,
	};
	let bootId: string | null = null;
	const wakeStartedAt = systemClock.now();
	const sessionAtStart = row.sandboxSessionId;
	let providerSandboxId = row.providerSandboxId;
	let goneName: string | undefined;
	const authorize = async (box: { memoryMb: number; vcpus: number }) => {
		({ bootId } = await Sentry.startSpan(
			{ name: "authorize boot", op: "billing" },
			() =>
				authorizeBoot({
					organizationId: row.organizationId,
					cloudWorkspaceId: row.id,
					createdByUserId: row.createdByUserId,
					...box,
					origin: "wake",
					traceId: span.spanContext().traceId,
					caller,
				}),
		));
		if (bootId) {
			scope.bootId = bootId;
			span.setAttribute("boot.id", bootId);
		}
	};
	const wakeOrReplace = async () => {
		const running = await wakeSandbox({
			providerSandboxId: row.providerSandboxId,
			claim,
			onlyIfRunning: true,
			beforeResume: authorize,
			bootId: () => bootId,
		}).catch(async (error) => {
			if (error instanceof SandboxUnavailableError) {
				goneName = error.snapshotExpired ? undefined : row.providerSandboxId;
				return null;
			}
			if (!(error instanceof SandboxCrashedError)) throw error;
			logControl("wake.crash_verdict", scope, error.verdict, "warn");
			if (!adoptSignIns) {
				const stopped = await stopSandbox(row.providerSandboxId);
				await recordBootEnd(scope, {
					sessionId: stopped.sessionId,
					reason: "crashed",
				});
			}
			return null;
		});
		if (running || adoptSignIns) return running;
		const name = goneName ?? nextSandboxNameFor(row.id);
		const held =
			!admitted &&
			(await admitBurst(
				scope,
				claim.vcpus,
				afterOwnStop ? AFTER_STOP_BURST : WAKE_BURST,
			));
		if (held) throw new HeldBackError();
		await settleWorkspaceNow(row.id, { final: false });
		await authorize(boxFor(claim.vcpus));
		providerSandboxId = await nameBox(row, name);
		const box = await provisionOnDrive({
			name,
			environment,
			claim,
			bootId,
		}).catch(async (error) => {
			// The reconcile finds rows by their listed box, and this name may have none.
			await queueConfirmWatch(row.id);
			throw error;
		});
		if (name !== row.providerSandboxId) {
			waitUntil(
				deleteSandbox(row.providerSandboxId, {
					keepEndedWithinMs: COST_MIRROR_READ_MS,
				}).catch((error) => {
					console.error(
						`[cloud-workspace] could not delete ${row.providerSandboxId}`,
						error,
					);
					Sentry.captureException(error, { tags: controlTags(scope) });
				}),
			);
		}
		return { ...box, booted: true, rebooted: true };
	};
	const logFailed = (error: unknown) =>
		logControl(
			"wake.failed",
			scope,
			{ ms: systemClock.now() - wakeStartedAt, ...wakeFailureFields(error) },
			"error",
		);
	const startupFailure = async (error: unknown) => {
		if (isCloudUsageRefusal(error) || isBurstRefusal(error)) return error;
		logFailed(error);
		return classifyWakeFailure(scope, error).catch((failure) => {
			Sentry.captureException(failure, { tags: controlTags(scope) });
			return error;
		});
	};
	const race: { error?: unknown } = {};
	const woken = await wakeOrReplace().catch(async (error) => {
		if (error instanceof HeldBackError) throw error;
		if (bootId) {
			const failed = bootId;
			await attachBootSession({ bootId: failed, providerSandboxId })
				.then(() =>
					releaseBoot(failed, "never_attached", { onlyUnattached: true }),
				)
				.catch(() => {});
		}
		const usageRefusal = isCloudUsageRefusal(error);
		if (
			!usageRefusal &&
			(await bootUnderWay(row.id, bootId).catch(() => false))
		) {
			race.error = error;
			return null;
		}
		throw await startupFailure(error);
	});
	if ("error" in race) {
		const other = await awaitOtherWake(
			row.id,
			sessionAtStart,
			wakeStartedAt + WAKE_READY_DEADLINE_MS + WINNER_RECORD_MARGIN_MS,
		);
		if (other) {
			logControl("wake.superseded", scope, {
				ms: systemClock.now() - wakeStartedAt,
			});
			return other;
		}
		throw await startupFailure(race.error);
	}
	if (!woken) return null;
	const { hostTarget, booted, rebooted, answer, expiresAt, sessionId } = woken;
	const set: Partial<CloudWorkspaceRow> = {
		...(hostTarget !== row.sandboxUrl ? { sandboxUrl: hostTarget } : {}),
		...(booted || adoptSignIns
			? { bootAgentCredentialDigest: agentCredentialDigest }
			: {}),
	};
	if (Object.keys(set).length > 0) {
		await db
			.update(cloudWorkspaces)
			.set(set)
			.where(
				and(
					eq(cloudWorkspaces.id, row.id),
					eq(cloudWorkspaces.providerSandboxId, providerSandboxId),
				),
			);
	}
	if (bootId) {
		await attachBootSession({ bootId, providerSandboxId }).catch((error) =>
			Sentry.captureException(error, { tags: controlTags(scope) }),
		);
	}
	await recordBootTrace(
		scope,
		span,
		rebooted && bootBeganSince(answer, wakeStartedAt) ? bootPhases(answer) : [],
	);
	const recorded =
		expiresAt &&
		(await markAwake(row.id, { expiresAt, sessionId }, providerSandboxId).catch(
			(error) => {
				logFailed(error);
				Sentry.captureException(error, { tags: controlTags(scope) });
				throw error;
			},
		));
	if (recorded === "moved") {
		// The row moved off this box while the wake ran, so it is no longer the workspace.
		await stopSandbox(providerSandboxId).catch((error) =>
			Sentry.captureException(error, { tags: controlTags(scope) }),
		);
		logControl("wake.box_moved", scope, { box: providerSandboxId }, "warn");
		throw new CloudWorkspaceNotStartedError();
	}
	await scheduleRulesRefresh(row.id, rulesExpireAt);
	if (rebooted) {
		logControl("wake.completed", scope, {
			ms: systemClock.now() - wakeStartedAt,
			"box.resumed": booted,
		});
	}
	const restart =
		booted || adoptSignIns
			? []
			: agentsToRestart(row.bootAgentCredentialDigest, agentCredentialDigest);
	return {
		hostTarget,
		booted,
		rebooted,
		agentsToRestart: restart,
		agentCredentialsChanged: restart.length > 0,
	};
}

async function nameBox(row: CloudWorkspaceRow, name: string): Promise<string> {
	const [moved] = await db
		.update(cloudWorkspaces)
		.set({ providerSandboxId: name })
		.where(
			and(
				eq(cloudWorkspaces.id, row.id),
				eq(cloudWorkspaces.providerSandboxId, row.providerSandboxId),
				inArray(cloudWorkspaces.status, ["awake", "asleep"]),
			),
		)
		.returning({ id: cloudWorkspaces.id });
	if (!moved) throw new CloudWorkspaceNotStartedError();
	return name;
}

/** Ends every process on the box and boots it again from a fresh claim. */
export async function restartCloudWorkspace(
	row: CloudWorkspaceRow,
	caller: WakeCaller,
): Promise<WokenCloudWorkspace> {
	const box = await describeSandbox(row.providerSandboxId);
	if (box?.session.state !== "running")
		return wakeCloudWorkspace(row, { caller });
	return wakeAfterStop(
		row,
		await stopAndSnapshot(row.providerSandboxId, { waitForSnapshot: false }),
		caller,
	);
}

/** Starts a box again after the caller ended its session, as a metered wake. */
export async function wakeAfterStop(
	row: CloudWorkspaceRow,
	stopped: { sessionId: string | null },
	caller: WakeCaller,
): Promise<WokenCloudWorkspace> {
	await recordBoxStopped(
		{ cloudWorkspaceId: row.id, organizationId: row.organizationId },
		{
			sessionId: stopped.sessionId ?? row.sandboxSessionId,
			reason: "restarted",
			box: row.providerSandboxId,
		},
		{ sent: true },
	);
	await queueSettleWorkspace(row.id);
	return wakeCloudWorkspace(row, { caller, afterOwnStop: true });
}
