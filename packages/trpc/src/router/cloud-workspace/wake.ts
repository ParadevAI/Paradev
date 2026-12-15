import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots, cloudWorkspaces } from "@superset/db/schema";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import {
	CLOUD_WORKSPACE_BOOTED_ATTRIBUTE,
	CLOUD_WORKSPACE_WAKE_TRANSACTION,
} from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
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
	attachBootSession,
	authorizeBoot,
	boxFor,
	queueSettleWorkspace,
	releaseBoot,
	settleWorkspaceNow,
} from "./meter";
import { nextSandboxNameFor } from "./provision";
import { recordSandboxAwake } from "./sandbox-expiry";
import {
	recordBootTrace,
	recordBoxStopped,
	recordSandboxAsleep,
} from "./sandbox-sleep";
import { failCloudWorkspace } from "./transition";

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

export const CLOUD_WORKSPACE_WAKE_HELD_KEY =
	"serverError.cloudWorkspace.wakeHeld";

/** A move holds the row's wakes so its box goes idle and stays asleep; the hold ends by itself. */
export class WakeHeldError extends TRPCError {
	constructor(readonly until: Date) {
		super({
			code: "PRECONDITION_FAILED",
			message: `This workspace is being upgraded. Try again after ${until.toISOString().slice(11, 16)} UTC.`,
			cause: {
				i18nKey: CLOUD_WORKSPACE_WAKE_HELD_KEY,
				i18nParams: { until: until.toISOString() },
			},
		});
	}
}

function refuseHeldWake(row: Pick<CloudWorkspaceRow, "wakeHeldUntil">): void {
	const until = row.wakeHeldUntil;
	if (until && until.getTime() > Date.now()) throw new WakeHeldError(until);
}

/** Resumes or extends the sandbox and records its current address. */
export async function wakeCloudWorkspace(
	row: CloudWorkspaceRow,
	options: { caller: WakeCaller },
): Promise<WokenCloudWorkspace>;
/** Hands the current sign-ins to a running box; null when the box is stopped. */
export async function wakeCloudWorkspace(
	row: CloudWorkspaceRow,
	options: { caller: WakeCaller; adoptSignIns: true },
): Promise<WokenCloudWorkspace | null>;
export async function wakeCloudWorkspace(
	row: CloudWorkspaceRow,
	options: { caller: WakeCaller; adoptSignIns?: boolean },
): Promise<WokenCloudWorkspace | null> {
	refuseHeldWake(row);
	try {
		return await Sentry.startSpan(
			{
				name: CLOUD_WORKSPACE_WAKE_TRANSACTION,
				op: "function",
				forceTransaction: true,
				attributes: { "cloud_workspace.id": row.id },
			},
			async (span) => {
				const current =
					row.workspaceDrive && !options.adoptSignIns
						? await joinBootUnderWay(row)
						: row;
				const result = await wake(current, options, span);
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

/**
 * A box another wake is making for this row: its boot is open and has no session yet.
 * A wake waits for that box instead of making its own boot and billing lock.
 */
export function wakeFailureFields(
	error: unknown,
): Record<string, string | number> {
	if (error instanceof SandboxNotReadyError) {
		return {
			"failure.reason": "host_not_ready",
			...(error.lastPhase ? { "failure.last_phase": error.lastPhase } : {}),
		};
	}
	const { name, code, status } = (error ?? {}) as Record<string, unknown>;
	return {
		"failure.reason": typeof name === "string" ? name : "unknown",
		...(typeof code === "string" ? { "failure.code": code } : {}),
		...(typeof status === "number" ? { "failure.status": status } : {}),
	};
}

async function joinBootUnderWay(
	row: CloudWorkspaceRow,
): Promise<CloudWorkspaceRow> {
	let joined = false;
	while (await bootUnderWay(row.id)) {
		joined = true;
		await systemClock.sleep(BOOT_UNDER_WAY_POLL_MS);
	}
	if (!joined) return row;
	const [current] = await db
		.select()
		.from(cloudWorkspaces)
		.where(eq(cloudWorkspaces.id, row.id));
	if (current?.status !== "awake" && current?.status !== "asleep") {
		throw new CloudWorkspaceNotStartedError();
	}
	return current;
}

const BOOT_UNDER_WAY_POLL_MS = 500;
const WINNER_RECORD_MARGIN_MS = 15_000;

async function otherWakeUnderWay(
	cloudWorkspaceId: string,
	ownBootId: string | null,
): Promise<boolean> {
	const [boot] = await db
		.select({ id: cloudWorkspaceBoots.id })
		.from(cloudWorkspaceBoots)
		.where(
			and(
				eq(cloudWorkspaceBoots.cloudWorkspaceId, cloudWorkspaceId),
				isNull(cloudWorkspaceBoots.stoppedAt),
				isNull(cloudWorkspaceBoots.vercelSessionId),
				ownBootId ? ne(cloudWorkspaceBoots.id, ownBootId) : undefined,
				sql`${cloudWorkspaceBoots.startedAt} > now() - interval '60 seconds'`,
			),
		)
		.limit(1);
	return Boolean(boot);
}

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
		if (current?.status !== "asleep" && current?.status !== "awake") break;
		await systemClock.sleep(BOOT_UNDER_WAY_POLL_MS);
	}
	return null;
}

async function bootUnderWay(cloudWorkspaceId: string): Promise<boolean> {
	const [boot] = await db
		.select({ id: cloudWorkspaceBoots.id })
		.from(cloudWorkspaceBoots)
		.where(
			and(
				eq(cloudWorkspaceBoots.cloudWorkspaceId, cloudWorkspaceId),
				isNull(cloudWorkspaceBoots.stoppedAt),
				isNull(cloudWorkspaceBoots.vercelSessionId),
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
		caller,
	}: { caller: WakeCaller; adoptSignIns?: boolean },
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
	let resumed: { sessionId: string | null; expiresAt: Date | null } | undefined;
	const wakeStartedAt = systemClock.now();
	const sessionAtStart = row.sandboxSessionId;
	const { workspaceDrive } = claim;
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
			onlyIfRunning: adoptSignIns || Boolean(workspaceDrive),
			beforeResume: async ({ resumedSession, ...box }) => {
				resumed = resumedSession;
				await authorize(box);
			},
			bootId: () => bootId,
		}).catch(async (error) => {
			if (!workspaceDrive) throw error;
			if (error instanceof SandboxUnavailableError) {
				goneName = error.snapshotExpired ? undefined : row.providerSandboxId;
				return null;
			}
			if (!(error instanceof SandboxCrashedError)) throw error;
			logControl("wake.crash_verdict", scope, error.verdict, "warn");
			if (!adoptSignIns) await stopSandbox(row.providerSandboxId);
			return null;
		});
		if (running || adoptSignIns || !workspaceDrive) return running;
		const name = goneName ?? nextSandboxNameFor(row.id);
		await settleWorkspaceNow(row.id);
		await authorize(boxFor(claim.vcpus));
		providerSandboxId = await nameBox(row, name);
		const box = await provisionOnDrive({
			name,
			environment,
			claim: { ...claim, workspaceDrive },
			bootId,
		});
		if (name !== row.providerSandboxId) {
			waitUntil(
				deleteSandbox(row.providerSandboxId).catch((error) => {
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
	const race: { error?: unknown } = {};
	const woken = await wakeOrReplace().catch(async (error) => {
		if (bootId) {
			const failed = bootId;
			await attachBootSession({ bootId: failed, providerSandboxId })
				.then(() =>
					releaseBoot(failed, "never_attached", { onlyUnattached: true }),
				)
				.catch(() => {});
		}
		const refused = isCloudUsageRefusal(error);
		if (
			!refused &&
			(await otherWakeUnderWay(row.id, bootId).catch(() => false))
		) {
			race.error = error;
			return null;
		}
		if (!refused) {
			logControl(
				"wake.failed",
				scope,
				{ ms: systemClock.now() - wakeStartedAt, ...wakeFailureFields(error) },
				"error",
			);
		}
		// A call here resumed the box, and no boot meters that session.
		if (resumed && refused) {
			console.error(
				`[cloud-workspace] ${row.id} was resumed past its limit; stopping it`,
			);
			try {
				if (resumed.expiresAt) {
					await recordSandboxAwake(row.id, {
						expiresAt: resumed.expiresAt,
						sessionId: resumed.sessionId,
					});
				}
				const stopped = await stopSandbox(row.providerSandboxId);
				await recordSandboxAsleep(row.id, {
					sessionId: stopped.sessionId ?? resumed.sessionId,
					reason: "usage_limit",
				});
				logControl(
					"meter.cap_stopped",
					scope,
					{ source: "wake", "end.reason": "usage_limit" },
					"warn",
				);
			} catch (stopError) {
				Sentry.captureException(stopError, { tags: controlTags(scope) });
			}
		}
		throw error;
	});
	if ("error" in race) {
		const other = await awaitOtherWake(
			row.id,
			sessionAtStart,
			wakeStartedAt + WAKE_READY_DEADLINE_MS + WINNER_RECORD_MARGIN_MS,
		);
		const ms = systemClock.now() - wakeStartedAt;
		if (other) {
			logControl("wake.superseded", scope, { ms });
			return other;
		}
		logControl(
			"wake.failed",
			scope,
			{ ms, ...wakeFailureFields(race.error) },
			"error",
		);
		throw race.error;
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
	if (
		expiresAt &&
		!(await recordSandboxAwake(
			row.id,
			{ expiresAt, sessionId },
			providerSandboxId,
		))
	) {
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
	refuseHeldWake(row);
	const box = await describeSandbox(row.providerSandboxId).catch((error) =>
		error instanceof SandboxUnavailableError ? null : Promise.reject(error),
	);
	if (!box?.running) return wakeCloudWorkspace(row, { caller });
	return wakeAfterStop(
		row,
		await stopAndSnapshot(row.providerSandboxId, {
			waitForSnapshot: !row.workspaceDrive,
		}),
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
		},
	);
	await queueSettleWorkspace(row.id);
	return wakeCloudWorkspace(row, { caller });
}

/**
 * For a sandbox that is gone or can never resume. An `awake` row nothing can
 * open would sit in the sidebar forever; failed is the state the client
 * already renders with a way out.
 */
export async function markSandboxUnavailable(
	row: CloudWorkspaceRow,
	error: SandboxUnavailableError,
): Promise<void> {
	console.error(`[cloud-workspace] ${row.id} sandbox unavailable`, error);
	await failCloudWorkspace({
		scope: { cloudWorkspaceId: row.id, organizationId: row.organizationId },
		from: ["awake", "asleep"],
		set: { sandboxUrl: null },
		reason: error.snapshotExpired ? "snapshot_expired" : "sandbox_gone",
		error,
	});
}
