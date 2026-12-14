import { rm } from "node:fs/promises";
import { sanitizePromptForPty } from "@superset/shared/agent-prompt-launch";
import { TRPCError } from "@trpc/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { pullRequests, workspaces } from "../../../db/schema";
import { invalidateLabelCache } from "../../../ports/static-ports";
import { isMissingPath } from "../../../runtime/path-state";
import { coercePullRequestState } from "../../../runtime/pull-requests/utils/pull-request-mappers";
import { trackConfigResolved } from "../../../runtime/setup/track-config-resolved";
import {
	removeDevAppProfile,
	runTeardown,
	type TeardownResult,
} from "../../../runtime/teardown";
import { disposeSessionsByWorkspaceId } from "../../../terminal/terminal";
import type { HostServiceContext } from "../../../types";
import type { GitTaskEnv } from "../../../workers/tasks/git";
import {
	ARCHIVE_WORKSPACE_SOURCES,
	UNARCHIVE_WORKSPACE_SOURCES,
} from "../../../workspaces/archive-sources";
import {
	type ArchiveState,
	isTombstoned,
	isUserArchived,
	notTombstoned,
	type TombstoneReason,
} from "../../../workspaces/archive-state";
import {
	archiveLocalWorkspace,
	getLocalWorkspace,
	restoreLocalWorkspaceTombstone,
	tombstoneLocalWorkspace,
	trackWorkspaceDeleted,
	unarchiveLocalWorkspace,
} from "../../../workspaces/local-workspace-store";
import { cancelAndWaitWorkspaceTitleCommit } from "../../../workspaces/workspace-title-jobs";
import type {
	DeleteInProgressCause,
	TeardownFailureCause,
} from "../../error-types";
import { protectedProcedure, router } from "../../index";
import { getHostWorktreeBaseDir } from "../settings/worktree-location";
import { isInsideSessionsRoot } from "../workspace-creation/shared/session-paths";
import { isInsideProjectWorktreesRoot } from "../workspace-creation/shared/worktree-paths";
import { createCleanupQueue } from "./cleanup-queue";
import {
	DeleteCancelledError,
	settleWithin,
	untilCancelled,
} from "./delete-cancellation";
import { cleanupGitOps, isIndeterminateGitTaskFailure } from "./git-ops";
import { isLocalCheckoutWorkspace } from "./is-local-checkout-workspace";
import { removeDirectoryTree } from "./remove-directory-tree";
import {
	claimWorktreeForDelete,
	releaseWorktreeForDelete,
} from "./worktrees-being-deleted";

/**
 * Process-local guard against concurrent destroys of the same workspace.
 * A second caller observes the live entry and gets a typed CONFLICT (with
 * `DELETE_IN_PROGRESS` cause) so the renderer can render a toast instead
 * of mistaking it for a dirty-worktree race and silently force-retrying.
 *
 * Doesn't survive a host-service crash mid-delete — but neither does the
 * destroy itself, and the saga is idempotent enough that a second attempt
 * after restart is safe.
 */
const destroysInFlight = new Set<string>();

/** @internal — exposed for tests to introspect / clear the guard. */
export const __testDestroysInFlight = destroysInFlight;

/** Patched in place by tests, like `cleanupGitOps`. */
export const cleanupTeardownOps = { runTeardown };

const restoresInFlight = new Set<string>();

// Above the worst case of one delete's own step timeouts (teardown 60s,
// worktree removal 120s, preflight 15s), so only a hung delete reaches it.
/** Patched in place by tests, like `cleanupGitOps`. */
export const cleanupQueueLimits = {
	slotTimeoutMs: 5 * 60_000,
	// Worktree removal stops itself at 120s; this covers it plus the folder fallback.
	reclaimGraceMs: 3 * 60_000,
};

/** File removals still running after their delete returned; they keep the in-flight claim. */
const abandonedReclaims = new Map<string, Promise<unknown>>();

const enqueueCleanup = createCleanupQueue({
	slotTimeoutMs: () => cleanupQueueLimits.slotTimeoutMs,
	onSlotTimeout: () =>
		console.warn(
			"[workspace-cleanup] a delete ran past its cleanup turn; cancelling it",
		),
});

/**
 * Claim a workspace for a restore. Returns the release function, or null
 * while a destroy or another restore of it is running. Destroy refuses to
 * start while the claim is held.
 */
export function claimWorkspaceRestore(
	workspaceId: string,
): (() => void) | null {
	if (destroysInFlight.has(workspaceId) || restoresInFlight.has(workspaceId)) {
		return null;
	}
	restoresInFlight.add(workspaceId);
	return () => restoresInFlight.delete(workspaceId);
}

export interface DestroyWorkspaceInput {
	workspaceId: string;
	deleteBranch: boolean;
	force: boolean;
	/**
	 * Teardown (step 2) behavior — deliberately separate from `force`, which
	 * only carries the destructive git semantics (skip preflight, double-force
	 * worktree removal):
	 *   - "blocking":    a failed script throws PRECONDITION_FAILED so an
	 *                    interactive caller can prompt a force-retry.
	 *   - "best-effort": always runs; a failure degrades to a warning. For
	 *                    non-interactive callers (CLI/SDK/MCP) with nobody to
	 *                    prompt — skipping instead would leak the resources the
	 *                    script provisions (#6174).
	 *   - "skip":        don't run — the interactive force-retry contract.
	 */
	teardownMode: "blocking" | "best-effort" | "skip";
	/** Delete only if the row is still the user archive stamped at this time. */
	expectedArchivedAt?: number;
	/** Remove files only when git confirms nothing unsaved is in them. */
	keepUnsavedWork?: boolean;
}

/**
 * Discriminated so the renderer can't accidentally treat
 * `{ canDelete: false, reason: null }` as a no-op — it's an unrepresentable
 * combination at the type level.
 */
type InspectResult =
	| {
			canDelete: true;
			reason: null;
			hasChanges: boolean;
			hasUnpushedCommits: boolean;
			/** The files are the project's checkout: deleting drops only the
			 * workspace record and its sessions. */
			sharesProjectCheckout: boolean;
	  }
	| {
			canDelete: false;
			reason: string;
			hasChanges: false;
			hasUnpushedCommits: false;
			sharesProjectCheckout: false;
	  };

export const workspaceCleanupRouter = router({
	/**
	 * Status preview for the v2 delete dialog. Co-located with `destroy` so
	 * the two can never disagree about what's blocked vs warned.
	 *
	 * Contract:
	 *   - canDelete: false      → render `reason` as a blocking banner.
	 *   - hasChanges/Unpushed   → render as warnings; user can still confirm.
	 *   - git failures (missing worktree, broken repo) → return as canDelete
	 *     with no warnings; the destroy saga handles those states best-effort.
	 *
	 * The git reads run in the host worker pool (gitWorktreeStateTask) so a
	 * slow status on a large worktree can't block the event loop.
	 */
	inspect: protectedProcedure
		.input(z.object({ workspaceId: z.string() }))
		.query(async ({ ctx, input, signal }): Promise<InspectResult> => {
			const { local, sharesProjectCheckout } = await isLocalCheckoutWorkspace(
				ctx,
				input.workspaceId,
			);
			// Nothing on disk goes away with a local workspace, so there is
			// no uncommitted or unpushed work to warn about losing.
			if (!local || sharesProjectCheckout) {
				return {
					canDelete: true,
					reason: null,
					hasChanges: false,
					hasUnpushedCommits: false,
					sharesProjectCheckout,
				};
			}

			try {
				const gitEnv = await cleanupGitOps.resolveGitEnv(
					ctx,
					local.worktreePath,
				);
				const state = await cleanupGitOps.readWorktreeState(
					{
						worktreePath: local.worktreePath,
						gitEnv,
						ignoreInitialCommit: local.type === "session",
					},
					signal,
				);
				return {
					canDelete: true,
					reason: null,
					hasChanges: state.hasChanges,
					hasUnpushedCommits: state.hasUnpushedCommits,
					sharesProjectCheckout: false,
				};
			} catch {
				return {
					canDelete: true,
					reason: null,
					hasChanges: false,
					hasUnpushedCommits: false,
					sharesProjectCheckout: false,
				};
			}
		}),

	/**
	 * Destroy a workspace in phases:
	 *
	 *   0.   Tombstone    ← the commit point, FIRST: the row tombstones
	 *                       (archivedAt/archiveReason "merged"|"deleted")
	 *                       and vanishes from default lists before any
	 *                       slow work, so the delete feels instant
	 *   1.   Preflight    — dirty-worktree check (skip if force)
	 *   2.   Teardown     — run the repo's teardown (per teardownMode)
	 *   3.   Local cleanup — PTYs, worktree
	 *   4.   Branch delete — optional local branch cleanup
	 *   5.   Caches
	 *
	 * A thrown failure — preflight conflict, blocking teardown, or the
	 * unrecoverable parts of step 3 — puts the row back as it was (live, or
	 * archived by the user) so the workspace reappears and stays retryable
	 * instead of orphaning disk state.
	 * Steps 4-5 (and the tolerated parts of step 3) degrade to warnings on
	 * a still-successful delete, and telemetry fires on that success. A
	 * crash after the archive is finished by the startup reconciler
	 * (runArchivedWorkspaceReconcile) with best-effort teardown.
	 *
	 * Force semantics (git only; teardown is governed by teardownMode):
	 *   - skips preflight (step 1)
	 *   - step 3b always uses `--force --force`
	 *   - step 4 always uses `-D` regardless: the `deleteBranch`
	 *     checkbox is the user's consent, so refusing unmerged branches
	 *     would just silently drop the opt-in.
	 *
	 * Typed errors for the renderer:
	 *   - CONFLICT             → dirty worktree; prompt force-retry.
	 *                            CONFLICT with `data.deleteInProgress` is a
	 *                            different beast — another destroy is in
	 *                            flight for the same workspace; surface as
	 *                            a toast and do NOT force-retry.
	 *   - PRECONDITION_FAILED with `data.teardownFailure` → teardown
	 *                            script failed; prompt force-retry
	 *
	 * A workspace on the project's own checkout (`type = "local"`, or any row
	 * whose path is the repo) runs only steps 0, 3a and 5: its files are the
	 * repository, shared with every other local workspace, so preflight,
	 * teardown, worktree removal and branch deletion are all skipped.
	 *   - PRECONDITION_FAILED  → no cloud API configured
	 *   - pass-through         → cloud auth / network failure
	 */
	destroy: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				deleteBranch: z.boolean().default(false),
				force: z.boolean().default(false),
				// Consent to NOT run the teardown script — set only by the
				// teardown-failed retry. Deliberately a separate flag from
				// `force`, which carries only the git-destructive consent
				// (dirty worktree / unpushed commits): a warned "Delete
				// anyway" must still run teardown, otherwise editing any
				// tracked file silently disables the user's cleanup script.
				skipTeardown: z.boolean().default(false),
			}),
		)
		.mutation(async ({ ctx, input }) =>
			destroyWorkspace(ctx, {
				workspaceId: input.workspaceId,
				deleteBranch: input.deleteBranch,
				force: input.force,
				teardownMode: input.skipTeardown ? "skip" : "blocking",
			}),
		),

	/**
	 * Reversible "Archive": stamps `archivedAt` with reason "user" so the
	 * workspace leaves the sidebar, and nothing else — no worktree, branch,
	 * or terminal work; the terminal reaper suspends its ptys once the undo
	 * window has passed. Same columns as `destroy`'s tombstone, told apart
	 * by the reason (see workspaces/archive-state.ts).
	 *
	 * Refuses tombstoned rows (already deleted; nothing to put away).
	 * Idempotent.
	 */
	archive: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				source: z.enum(ARCHIVE_WORKSPACE_SOURCES),
			}),
		)
		.mutation(({ ctx, input }) => {
			assertArchivable(
				getLocalWorkspace(ctx.db, input.workspaceId),
				input.workspaceId,
			);
			const row = archiveLocalWorkspace(ctx, input.workspaceId, input.source);
			return { success: true as const, archivedAt: row?.archivedAt ?? null };
		}),

	/** Clears a user archive, returning the workspace to the sidebar. Idempotent. */
	unarchive: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string(),
				source: z.enum(UNARCHIVE_WORKSPACE_SOURCES),
			}),
		)
		.mutation(({ ctx, input }) => {
			const local = getLocalWorkspace(ctx.db, input.workspaceId);
			assertArchivable(local, input.workspaceId);
			const row = unarchiveLocalWorkspace(ctx, input.workspaceId, input.source);
			return { success: true as const, archivedAt: row?.archivedAt ?? null };
		}),
});

/** A row can move between live and archived only while it exists and has
 * not been destroyed: a tombstone is gone from every list already. */
function assertArchivable(
	local: ArchiveState | undefined,
	workspaceId: string,
): asserts local is ArchiveState {
	if (!local) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Workspace not found: ${workspaceId}`,
		});
	}
	if (isTombstoned(local)) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "This workspace has already been deleted.",
		});
	}
}

export async function destroyWorkspace(
	ctx: HostServiceContext,
	input: DestroyWorkspaceInput,
) {
	if (destroysInFlight.has(input.workspaceId)) {
		throw new TRPCError({
			code: "CONFLICT",
			message: "Deletion already in progress for this workspace",
			cause: { kind: "DELETE_IN_PROGRESS" } satisfies DeleteInProgressCause,
		});
	}
	if (restoresInFlight.has(input.workspaceId)) {
		throw new TRPCError({
			code: "CONFLICT",
			message: "This workspace is being restored",
			cause: { kind: "DELETE_IN_PROGRESS" } satisfies DeleteInProgressCause,
		});
	}
	destroysInFlight.add(input.workspaceId);
	try {
		return await runDestroy(ctx, input);
	} finally {
		const release = () => {
			destroysInFlight.delete(input.workspaceId);
			releaseWorktreeForDelete(input.workspaceId);
		};
		const reclaim = abandonedReclaims.get(input.workspaceId);
		abandonedReclaims.delete(input.workspaceId);
		if (reclaim) {
			void reclaim.catch(() => {}).finally(release);
		} else {
			release();
		}
	}
}

async function runDestroy(
	ctx: HostServiceContext,
	input: DestroyWorkspaceInput,
) {
	await cancelAndWaitWorkspaceTitleCommit(ctx.db, input.workspaceId);
	const warnings: string[] = [];

	// `isLocalCheckoutWorkspace` already loads workspace + project rows from
	// sqlite; thread them through to avoid duplicate sync queries downstream.
	const { local, project, sharesProjectCheckout } =
		await isLocalCheckoutWorkspace(ctx, input.workspaceId);

	// ─── Step 0: Tombstone (the commit point) ──────────────────────
	// FIRST, before any slow work (git preflight, teardown script): the
	// tombstone is a durable delete-intent record, and its broadcast is
	// what drops the row from every list — tombstoning up front is what
	// makes the delete feel instant. If the host crashes mid-cleanup the
	// startup reconciler finishes the job with best-effort teardown. ANY
	// failure below puts the row back as it was (live, or archived by the
	// user — deleting from the Archived view must not resurrect a row in
	// the sidebar) so the workspace reappears and stays retryable. The
	// renderer's delete dialog is globally mounted (not under the row) so
	// a teardown-failure prompt survives the row vanishing here. Sessions
	// tombstone too — they're workspaces with a little missing data (no
	// project, no PRs; reason is always "deleted"), and session folder
	// names are claimed against ALL rows including tombstones, so a
	// tombstone's path can't be reused.
	if (input.expectedArchivedAt !== undefined) {
		const current = getLocalWorkspace(ctx.db, input.workspaceId);
		if (
			!current ||
			!isUserArchived(current) ||
			current.archivedAt !== input.expectedArchivedAt
		) {
			throw new TRPCError({
				code: "CONFLICT",
				message: "Workspace changed after it was selected for deletion",
			});
		}
	}
	const previous = local
		? tombstoneLocalWorkspace(
				ctx,
				input.workspaceId,
				archiveReasonFor(ctx, local),
			)
		: undefined;
	if (local && previous && !sharesProjectCheckout) {
		claimWorktreeForDelete(input.workspaceId, local.worktreePath);
	}

	try {
		return await enqueueCleanup(async (signal) => {
			// Re-created on the same branch while this delete waited: the new
			// workspace adopted the folder, so it is no longer ours to tear down.
			const adoptedByLiveWorkspace =
				local != null &&
				!sharesProjectCheckout &&
				liveWorkspaceOwnsPath(ctx, input.workspaceId, local.worktreePath);
			if (adoptedByLiveWorkspace) {
				warnings.push(
					`Left ${local.worktreePath} on disk: another workspace now uses it`,
				);
			}
			const filesBelongElsewhere =
				sharesProjectCheckout || adoptedByLiveWorkspace;
			// ─── Step 1: Preflight ─────────────────────────────────────
			// Block only on dirty worktree (the common "I forgot to commit"
			// case). Missing/broken local state is handled by the cleanup phase.
			// Sessions are standalone repos — the same dirty check applies even
			// though they have no project row.
			if (
				!input.force &&
				!filesBelongElsewhere &&
				local &&
				(project || local.type === "session")
			) {
				try {
					const gitEnv = await untilCancelled(
						signal,
						cleanupGitOps.resolveGitEnv(ctx, local.worktreePath),
					);
					const state = await untilCancelled(
						signal,
						cleanupGitOps.readWorktreeState(
							{ worktreePath: local.worktreePath, gitEnv },
							signal,
						),
					);
					if (state.hasChanges) {
						throw new TRPCError({
							code: "CONFLICT",
							message: "Worktree has uncommitted changes",
						});
					}
				} catch (err) {
					if (err instanceof TRPCError || err instanceof DeleteCancelledError) {
						throw err;
					}
					if (isIndeterminateGitTaskFailure(err)) {
						// Timeout/pool failure: dirty-state is UNKNOWN. Fail closed on
						// this destructive path rather than silently skipping the
						// dirty-worktree block — a retry usually succeeds (the first
						// attempt warmed the FS cache), and force skips preflight
						// entirely as the explicit escape hatch.
						const message = err instanceof Error ? err.message : String(err);
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: `Couldn't verify worktree state at ${local.worktreePath}: ${message}`,
						});
					}
					// Can't read status (missing worktree dir, etc.) — not a
					// conflict. Continue; step 3b will skip idempotently.
				}
			}

			// ─── Step 2: Teardown ──────────────────────────────────────
			// Script is the user's last chance to stop services / flush state
			// before the workspace goes away. Runs after the archive so the
			// (potentially slow) script never delays the row leaving the UI; a
			// blocking failure throws, the catch below un-archives, and the
			// globally-mounted dialog re-opens with a force-retry.
			// A teardown script on the shared checkout would stop services every
			// other local workspace on it is using.
			if (
				input.teardownMode !== "skip" &&
				!filesBelongElsewhere &&
				local &&
				project
			) {
				const teardown: TeardownResult = await untilCancelled(
					signal,
					cleanupTeardownOps.runTeardown({
						db: ctx.db,
						workspaceId: input.workspaceId,
						worktreePath: local.worktreePath,
						repoPath: project.repoPath,
						projectId: project.id,
						abortSignal: signal,
					}),
				);
				if (teardown.status === "failed") {
					if (input.teardownMode === "blocking") {
						const cause: TeardownFailureCause = {
							kind: "TEARDOWN_FAILED",
							exitCode: teardown.exitCode,
							signal: teardown.signal,
							timedOut: teardown.timedOut,
							outputTail: teardown.outputTail,
						};
						// Recoverable via force-retry — an expected user-script failure, not a
						// service bug; must not be reported as a 500.
						throw new TRPCError({
							code: "PRECONDITION_FAILED",
							message: "Teardown script failed",
							cause,
						});
					}
					warnings.push(formatTeardownWarning(teardown));
				}
			}

			if (local && project) {
				trackConfigResolved({
					api: ctx.api,
					organizationId: ctx.organizationId,
					workspaceId: input.workspaceId,
					phase: "archive",
					repoPath: project.repoPath,
					projectId: project.id,
					worktreePath: local.worktreePath,
				});
			}

			const result = await runDestroyPhases(ctx, input, {
				local,
				project,
				sharesProjectCheckout: filesBelongElsewhere,
				warnings,
				signal,
			});
			// Telemetry at the true commit: a failed destroy restores the row below and
			// must not count, and a retried destroy must count exactly once.
			if (previous && local) trackWorkspaceDeleted(ctx, local);
			return result;
		});
	} catch (err) {
		if (previous) {
			restoreLocalWorkspaceTombstone(ctx, input.workspaceId, previous);
		}
		if (err instanceof DeleteCancelledError) {
			throw new TRPCError({
				code: "INTERNAL_SERVER_ERROR",
				message:
					"Deleting took too long and was stopped. The workspace is back; try again.",
			});
		}
		throw err;
	}
}

function liveWorkspaceOwnsPath(
	ctx: HostServiceContext,
	workspaceId: string,
	worktreePath: string,
): boolean {
	const owner = ctx.db
		.select({ id: workspaces.id })
		.from(workspaces)
		.where(
			and(
				notTombstoned,
				eq(workspaces.worktreePath, worktreePath),
				ne(workspaces.id, workspaceId),
			),
		)
		.get();
	return owner !== undefined;
}

/** "merged" when the linked PR was observed merged; every other delete —
 * open/closed/draft PR or none at all — is a plain "deleted". */
function archiveReasonFor(
	ctx: HostServiceContext,
	local: { pullRequestId: string | null },
): TombstoneReason {
	if (!local.pullRequestId) return "deleted";
	try {
		const pr = ctx.db.query.pullRequests
			.findFirst({ where: eq(pullRequests.id, local.pullRequestId) })
			.sync();
		return coercePullRequestState(pr?.state ?? null) === "merged"
			? "merged"
			: "deleted";
	} catch (err) {
		// A reason lookup failure must never block the delete — but a merged
		// workspace misfiled under Deleted deserves a trace.
		console.warn("[workspace-cleanup] archive reason lookup failed", {
			pullRequestId: local.pullRequestId,
			err,
		});
		return "deleted";
	}
}

async function runDestroyPhases(
	ctx: HostServiceContext,
	input: DestroyWorkspaceInput,
	{
		local,
		project,
		sharesProjectCheckout,
		warnings,
		signal,
	}: Pick<
		Awaited<ReturnType<typeof isLocalCheckoutWorkspace>>,
		"local" | "project" | "sharesProjectCheckout"
	> & { warnings: string[]; signal: AbortSignal },
) {
	// ─── Step 3: Local cleanup ─────────────────────────────────────
	// 3a. PTYs
	try {
		const killed = await untilCancelled(
			signal,
			disposeSessionsByWorkspaceId(input.workspaceId, ctx.db),
		);
		if (killed.failed > 0) {
			warnings.push(`${killed.failed} terminal(s) may still be running`);
		}
	} catch (err) {
		if (err instanceof DeleteCancelledError) throw err;
		const message = err instanceof Error ? err.message : String(err);
		warnings.push(`Failed to dispose terminal sessions: ${message}`);
	}

	try {
		await untilCancelled(
			signal,
			Promise.resolve(ctx.runtime.closeChats?.(input.workspaceId)),
		);
	} catch (err) {
		if (err instanceof DeleteCancelledError) throw err;
		const message = err instanceof Error ? err.message : String(err);
		warnings.push(`Failed to stop chat sessions: ${message}`);
	}

	// 3b. Worktree. Double-force unlocks the rare locked-worktree case and
	//     clears stale metadata when the directory was manually removed.
	//     Runs in the worker pool: the removal is a recursive delete of the
	//     whole worktree directory, which would otherwise stall the loop.
	let worktreeRemoved = false;
	let branchDeleted = false;
	let repoGitEnv: GitTaskEnv | null = null;
	// Past here files start to go. A cancel waits for this part instead of
	// interrupting it: a half-removed worktree can be neither restored nor
	// reliably finished by the startup reconciler.
	const reclaimDisk = async () => {
		if (
			local &&
			!sharesProjectCheckout &&
			liveWorkspaceOwnsPath(ctx, input.workspaceId, local.worktreePath)
		) {
			warnings.push(
				`Left ${local.worktreePath} on disk: another workspace now uses it`,
			);
			return;
		}
		if (sharesProjectCheckout) {
			// The files are the repository itself; nothing on disk belongs to
			// this workspace alone.
		} else if (local?.type === "session") {
			// Sessions are standalone repos in the managed sessions root — no
			// `git worktree remove`, just delete the folder. The root guard is
			// load-bearing: a corrupt worktreePath must never point rm -rf at
			// user data, so anything outside the root is left on disk (warned)
			// while the row delete proceeds.
			worktreeRemoved = isMissingPath(local.worktreePath, {
				followSymlinks: false,
			});
			if (!worktreeRemoved) {
				if (!isInsideSessionsRoot(local.worktreePath)) {
					warnings.push(
						`Skipped folder removal at ${local.worktreePath}: not inside the managed sessions root`,
					);
				} else {
					if (input.keepUnsavedWork) {
						await assertNothingUnsaved(ctx, local.worktreePath);
					}
					try {
						await rm(local.worktreePath, { recursive: true, force: true });
						worktreeRemoved = true;
					} catch (err) {
						const message = err instanceof Error ? err.message : String(err);
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: `Failed to remove session folder at ${local.worktreePath}: ${message}`,
						});
					}
				}
			}
		} else if (local && !project) {
			worktreeRemoved = isMissingPath(local.worktreePath, {
				followSymlinks: false,
			});
			if (!worktreeRemoved) {
				warnings.push(
					`Skipped worktree removal at ${local.worktreePath}: project metadata is missing`,
				);
			}
		}
		if (local && project && !sharesProjectCheckout) {
			worktreeRemoved = isMissingPath(local.worktreePath, {
				followSymlinks: false,
			});
			const repoMissing = isMissingPath(project.repoPath);
			if (repoMissing && !worktreeRemoved) {
				// The project repo was moved or deleted outside Superset: there is
				// no repository to run `git worktree remove` in, and the worktree's
				// gitdir pointer is already dead, so no retry can ever succeed.
				// Only a genuine ENOENT takes this branch — a repo this process
				// merely cannot read (EPERM/EACCES) is not gone, and keeps the
				// "failed to open" throw below rather than losing its worktree.
				// Delete the folder directly under the same root guard the
				// sessions branch uses — anything outside the project's managed
				// worktrees root is left on disk (warned) while the delete proceeds.
				const worktreeBaseDir =
					project.worktreeBaseDir ?? getHostWorktreeBaseDir(ctx);
				if (input.keepUnsavedWork) {
					throw new TRPCError({
						code: "CONFLICT",
						message: `Kept ${local.worktreePath}: project repo at ${project.repoPath} is missing`,
					});
				}
				if (
					!isInsideProjectWorktreesRoot(
						local.worktreePath,
						project,
						worktreeBaseDir,
					)
				) {
					warnings.push(
						`Skipped worktree removal at ${local.worktreePath}: project repo at ${project.repoPath} is missing and the folder is outside the managed worktrees root`,
					);
				} else {
					try {
						await rm(local.worktreePath, { recursive: true, force: true });
						worktreeRemoved = true;
					} catch (err) {
						const message = err instanceof Error ? err.message : String(err);
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: `Failed to remove worktree at ${local.worktreePath}: ${message}`,
						});
					}
				}
			} else if (!repoMissing) {
				try {
					repoGitEnv = await cleanupGitOps.resolveGitEnv(ctx, project.repoPath);
				} catch (err) {
					const message = err instanceof Error ? err.message : String(err);
					if (!worktreeRemoved) {
						throw new TRPCError({
							code: "INTERNAL_SERVER_ERROR",
							message: `Failed to open project repo at ${project.repoPath}: ${message}`,
						});
					}
					warnings.push(
						`Failed to open project repo at ${project.repoPath}: ${message}`,
					);
				}
			}

			if (repoGitEnv) {
				// A task failure here means the post-remove state is unknown —
				// treat that like "still registered" and block rather than risk
				// orphaning disk past the archive commit point.
				let stillRegistered = true;
				let removeError: string | undefined;
				try {
					({ stillRegistered, removeError } =
						await cleanupGitOps.removeWorktree({
							repoPath: project.repoPath,
							worktreePath: local.worktreePath,
							gitEnv: repoGitEnv,
							force: !input.keepUnsavedWork,
						}));
				} catch (err) {
					const message = err instanceof Error ? err.message : String(err);
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: `Failed to verify worktree removal at ${local.worktreePath}: ${message}`,
					});
				}
				if (stillRegistered) {
					// git still tracks a live worktree here — removal genuinely
					// failed. Un-archive so the workspace stays visible and
					// retryable instead of orphaning disk past the commit point.
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: `Failed to remove worktree at ${local.worktreePath}${
							removeError ? `: ${removeError}` : ""
						}`,
					});
				}
				if (!isMissingPath(local.worktreePath, { followSymlinks: false })) {
					// Unregistered is not removed: git's unregistration and its
					// recursive delete are not atomic, so `remove --force --force`
					// can drop the registration and still fail partway through
					// deleting files (locked file, live writer). Trusting the
					// registry alone silently orphaned the folder — no list shows
					// it, and a retry reports success without touching it (#6730).
					// Fall back to the same guarded direct removal the other
					// branches use.
					const worktreeBaseDir =
						project.worktreeBaseDir ?? getHostWorktreeBaseDir(ctx);
					if (
						!isInsideProjectWorktreesRoot(
							local.worktreePath,
							project,
							worktreeBaseDir,
						)
					) {
						warnings.push(
							`Worktree at ${local.worktreePath} is no longer registered with git, but its folder is outside the managed worktrees root and was left on disk`,
						);
					} else {
						try {
							await removeDirectoryTree(local.worktreePath);
						} catch (err) {
							const message = err instanceof Error ? err.message : String(err);
							throw new TRPCError({
								code: "INTERNAL_SERVER_ERROR",
								message: `Worktree at ${local.worktreePath} is no longer registered with git, but its folder could not be removed: ${message}${
									removeError ? ` (git worktree remove: ${removeError})` : ""
								}`,
							});
						}
					}
				}
				// The outside-root branch above leaves the folder in place, so
				// report removal from the final disk state rather than assuming
				// this path always cleared it (#6785 review). `isMissingPath`
				// rather than `existsSync`: a leftover this process cannot read,
				// or a dangling symlink, still exists and must not be reported
				// as removed.
				worktreeRemoved = isMissingPath(local.worktreePath, {
					followSymlinks: false,
				});
			}
		}

		// ─── Step 4: Optional branch delete ────────────────────────────
		// After the local commit point so a failure here can't block the delete.
		// An absent ref (renamed, pruned, or never materialized) already
		// satisfies the goal, so the task skips the delete without a scary
		// warning; a thrown git failure lands in the warning below rather than
		// being mistaken for "already gone".
		if (repoGitEnv && project && local?.branch && input.deleteBranch) {
			try {
				await cleanupGitOps.deleteLocalBranch({
					repoPath: project.repoPath,
					branch: local.branch,
					gitEnv: repoGitEnv,
				});
				branchDeleted = true;
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				warnings.push(`Failed to delete branch ${local.branch}: ${message}`);
			}
		}

		// ─── Step 5: Caches ────────────────────────────────────────────
		if (local) {
			try {
				invalidateLabelCache(input.workspaceId);
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				warnings.push(`Failed to invalidate label cache: ${message}`);
			}

			// The desktop dev app profile, last: every throw above un-archives the
			// workspace and hands it back to the user, and a workspace that came
			// back must still have its logins and browser storage. By here nothing
			// can roll the delete back. Swallows its own failures — reclaiming
			// disk must never fail a delete.
			await removeDevAppProfile({ workspaceId: local.id });
			// Legacy profiles may be shared. Preserve them silently when another
			// workspace still uses the name (or the ownership lookup fails).
			if (!sharesProfileWithLiveWorkspace(ctx, local)) {
				await removeDevAppProfile({ workspaceName: local.name });
			}
		}
	};
	const reclaim = reclaimDisk();
	try {
		await untilCancelled(signal, reclaim);
	} catch (err) {
		if (!(err instanceof DeleteCancelledError)) throw err;
		const outcome = await settleWithin(
			reclaim,
			cleanupQueueLimits.reclaimGraceMs,
		);
		if (!outcome.settled) {
			abandonedReclaims.set(input.workspaceId, reclaim);
			warnings.push(
				"Removing the files is taking too long; it keeps going in the background",
			);
			if (local) {
				worktreeRemoved = isMissingPath(local.worktreePath, {
					followSymlinks: false,
				});
			}
		}
	}

	return {
		success: true,
		// Workspaces have no cloud row to delete any more. Released CLI/SDK
		// binaries still read this field, so it stays in the response.
		cloudDeleted: false,
		// An unknown id still succeeds, as released callers expect; this is
		// the only signal that nothing on this host had that id.
		found: local !== undefined,
		worktreeRemoved,
		branchDeleted,
		warnings: [...warnings],
	};
}

/**
 * True when a live workspace still answers to this name. Legacy dev apps
 * derived profiles from names, so the survivor must keep that shared data.
 *
 * Reads fail closed (assume shared): leaving a directory on disk is the
 * recoverable mistake, and the startup sweep collects it once it goes stale.
 */
function sharesProfileWithLiveWorkspace(
	ctx: HostServiceContext,
	local: { id: string; name: string },
): boolean {
	// Defensive: rows written before the name column was backfilled carry ""
	// and test fixtures carry nothing at all. Neither names a profile.
	if (typeof local.name !== "string" || !local.name.trim()) return false;
	const profileKey = local.name.trim();
	try {
		// Compared trimmed in JS rather than matched in SQL: the profile key is
		// the trimmed name, so "foo" and " foo" share a directory that an
		// equality match would miss. The row count here is per host, and this
		// path already does far heavier work.
		const rows = ctx.db.query.workspaces
			.findMany({
				columns: { id: true, name: true },
				// A user-archived row still owns its profile directory.
				where: notTombstoned,
			})
			.sync();
		return rows.some(
			(row) => row.id !== local.id && row.name?.trim() === profileKey,
		);
	} catch (err) {
		console.warn("[workspace-cleanup] profile name-sharing lookup failed", err);
		return true;
	}
}

function formatTeardownWarning(
	teardown: Extract<TeardownResult, { status: "failed" }>,
): string {
	const detail = teardown.timedOut
		? "timed out"
		: teardown.exitCode !== null
			? `exit code ${teardown.exitCode}`
			: teardown.signal !== null
				? `signal ${teardown.signal}`
				: "unknown failure";
	// Tail is raw PTY bytes; strip control sequences for the plain-text
	// warnings channel (CLI/SDK/MCP).
	const tail = sanitizePromptForPty(teardown.outputTail).trim();
	return tail
		? `Teardown script failed (${detail}): ${tail}`
		: `Teardown script failed (${detail})`;
}

async function assertNothingUnsaved(
	ctx: HostServiceContext,
	worktreePath: string,
): Promise<void> {
	const gitEnv = await cleanupGitOps.resolveGitEnv(ctx, worktreePath);
	const state = await cleanupGitOps.readWorktreeState({
		worktreePath,
		gitEnv,
		failOnUnknownCommits: true,
	});
	if (state.hasChanges || state.hasUnpushedCommits) {
		throw new TRPCError({
			code: "CONFLICT",
			message: `Kept ${worktreePath}: it has unsaved work`,
		});
	}
}
