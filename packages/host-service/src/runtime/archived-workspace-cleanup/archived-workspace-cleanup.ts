import { and, eq, isNull, min } from "drizzle-orm";
import type { HostDb } from "../../db";
import {
	hostSettings,
	projects,
	userArchiveRetention,
	workspaceArchiveDefaults,
	workspaces,
} from "../../db/schema";
import { destroyWorkspace } from "../../trpc/router/workspace-cleanup";
import { cleanupGitOps } from "../../trpc/router/workspace-cleanup/git-ops";
import { isLocalCheckoutWorkspace } from "../../trpc/router/workspace-cleanup/is-local-checkout-workspace";
import type { HostServiceContext } from "../../types";
import {
	DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS,
	userArchived,
} from "../../workspaces/archive-state";
import { ARCHIVE_STOP_GRACE_MS } from "../archived-workspace-stop/archived-workspace-stop";
import {
	archivedChangesMessage,
	archivedChangesRef,
	NESTED_REPO_CODE,
} from "../git/save-uncommitted-changes";
import { isMissingPath } from "../path-state";

const HOUR_MS = 60 * 60 * 1000;
export const ARCHIVED_WORKSPACE_CLEANUP_INTERVAL_MS = HOUR_MS;
export const ARCHIVED_WORKSPACE_CLEANUP_TICK_MS = 5 * 60 * 1000;
export const ARCHIVED_WORKSPACE_RETENTION_OPTIONS = [0, 3, 7] as const;
export type ArchivedWorkspaceRetentionDays =
	(typeof ARCHIVED_WORKSPACE_RETENTION_OPTIONS)[number];
export const ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS = [
	0, 1, 24, 72, 168,
] as const;
export type ArchivedWorkspaceRetentionHours =
	(typeof ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS)[number];
const PREVIOUS_DEFAULT_HOURS = 72;

// A host-wide setting has no known author. Honor longer windows, but never
// apply a previous user's immediate or one-hour deletion to another user.
export function legacyRetentionFloor(
	db: HostDb,
): ArchivedWorkspaceRetentionHours {
	const settings = db
		.select({
			days: hostSettings.archivedWorkspaceRetentionDays,
			floor: hostSettings.legacyArchiveRetentionFloorHours,
		})
		.from(hostSettings)
		.where(eq(hostSettings.id, 1))
		.get();
	const floor = settings?.floor;
	if (floor === 24 || floor === 72 || floor === 168) return floor;
	const days = settings?.days;
	return days === 7
		? 168
		: days === 3
			? 72
			: DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS;
}

export function readStoredRetention(db: HostDb, userId: string) {
	return db
		.select()
		.from(userArchiveRetention)
		.where(eq(userArchiveRetention.userId, userId))
		.get()?.hours;
}

export function getArchivedWorkspaceRetentionHours(db: HostDb) {
	return (
		db
			.select({ hours: min(userArchiveRetention.hours) })
			.from(userArchiveRetention)
			.get()?.hours ?? DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS
	);
}

export function listArchiveDefaults(db: HostDb, userId?: string) {
	const floor = legacyRetentionFloor(db);
	return db
		.select({
			id: workspaces.id,
			archivedAt: workspaces.archivedAt,
			ownerId: workspaces.createdByUserId,
			configured: userArchiveRetention.hours,
			hours: workspaceArchiveDefaults.retentionHours,
		})
		.from(workspaces)
		.leftJoin(
			userArchiveRetention,
			eq(userArchiveRetention.userId, workspaces.createdByUserId),
		)
		.leftJoin(projects, eq(projects.id, workspaces.projectId))
		.leftJoin(
			workspaceArchiveDefaults,
			and(
				eq(workspaceArchiveDefaults.workspaceId, workspaces.id),
				eq(workspaceArchiveDefaults.archivedAt, workspaces.archivedAt),
			),
		)
		.where(
			and(
				userArchived,
				isNull(projects.deletedAt),
				userId ? eq(workspaces.createdByUserId, userId) : undefined,
			),
		)
		.all()
		.flatMap(({ ownerId, hours, ...row }) =>
			ownerId
				? [
						{
							...row,
							ownerId,
							hours:
								row.configured ??
								Math.max(floor, hours ?? PREVIOUS_DEFAULT_HOURS),
						},
					]
				: [],
		);
}

// An older desktop must never promise more time to restore than the host allows.
export function legacyRetentionDays(
	hours: ArchivedWorkspaceRetentionHours,
): ArchivedWorkspaceRetentionDays {
	if (hours === 168) return 7;
	if (hours === 72) return 3;
	return 0;
}

/** A retention of an hour or less is checked every tick, longer ones hourly. */
export function isArchivedWorkspaceCleanupDue({
	now,
	lastRunAt,
	retentionHours,
}: {
	now: number;
	lastRunAt: number;
	retentionHours: number;
}): boolean {
	return (
		retentionHours <= 1 ||
		now - lastRunAt >= ARCHIVED_WORKSPACE_CLEANUP_INTERVAL_MS
	);
}

interface ArchivedRow {
	id: string;
	archivedAt: number;
}

export function selectExpiredArchivedWorkspaces<
	T extends { id: string; archivedAt: number | null; hours?: number },
>(
	rows: T[],
	now: number,
	retentionHours: number | null = null,
): (T & ArchivedRow)[] {
	return rows.filter((row): row is T & ArchivedRow => {
		const hours =
			retentionHours ?? row.hours ?? DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS;
		return (
			row.archivedAt !== null &&
			row.archivedAt <= now - Math.max(hours * HOUR_MS, ARCHIVE_STOP_GRACE_MS)
		);
	});
}

type CleanupSkipReason =
	| "nested-repository"
	| "uncommitted-changes"
	| "local-commits"
	| "failed";

export interface SkippedArchive extends ArchivedRow {
	reason: CleanupSkipReason;
}

const skippedArchives = new WeakMap<HostDb, Map<string, SkippedArchive[]>>();

export function listSkippedArchives(db: HostDb, userId: string) {
	return skippedArchives.get(db)?.get(userId);
}

export async function prepareArchivedWorkspaceForDelete(
	ctx: HostServiceContext,
	workspaceId: string,
): Promise<"ready" | CleanupSkipReason> {
	const { local, project, sharesProjectCheckout } =
		await isLocalCheckoutWorkspace(ctx, workspaceId);
	if (!local) return "failed";
	if (sharesProjectCheckout) return "ready";
	if (isMissingPath(local.worktreePath, { followSymlinks: false }))
		return "ready";
	try {
		const gitEnv = await cleanupGitOps.resolveGitEnv(ctx, local.worktreePath);
		if (local.type === "session") {
			const state = await cleanupGitOps.readWorktreeState({
				worktreePath: local.worktreePath,
				gitEnv,
				failOnUnknownCommits: true,
			});
			if (state.hasChanges) return "uncommitted-changes";
			return state.hasUnpushedCommits ? "local-commits" : "ready";
		}
		if (!project || isMissingPath(project.repoPath)) return "failed";
		await cleanupGitOps.saveUncommittedChanges({
			worktreePath: local.worktreePath,
			gitEnv,
			ref: archivedChangesRef(workspaceId),
			message: archivedChangesMessage(local.branch),
		});
		return "ready";
	} catch (err) {
		if (
			err instanceof Error &&
			"code" in err &&
			err.code === NESTED_REPO_CODE
		) {
			return "nested-repository";
		}
		console.warn("[archived-workspace-cleanup] kept an archived workspace", {
			workspaceId,
			err,
		});
		return "failed";
	}
}

const runningHosts = new WeakSet<HostServiceContext>();

/**
 * Deletes user-archived workspaces archived longer ago than the owner's
 * retention setting. Keeps the branch and saves uncommitted changes to
 * `archivedChangesRef(workspaceId)` first.
 */
export async function runArchivedWorkspaceCleanup(
	ctx: HostServiceContext,
	{
		now = Date.now(),
		destroy = destroyWorkspace,
		prepare = prepareArchivedWorkspaceForDelete,
	}: {
		now?: number;
		destroy?: typeof destroyWorkspace;
		prepare?: typeof prepareArchivedWorkspaceForDelete;
	} = {},
): Promise<number> {
	if (runningHosts.has(ctx)) return 0;
	runningHosts.add(ctx);
	try {
		let deleted = 0;
		const skipped = new Map<string, SkippedArchive[]>();
		for (const {
			id,
			archivedAt,
			ownerId,
			configured,
		} of selectExpiredArchivedWorkspaces(listArchiveDefaults(ctx.db), now)) {
			const recordSkip = (reason: CleanupSkipReason) => {
				const rows = skipped.get(ownerId) ?? [];
				rows.push({ id, archivedAt, reason });
				skipped.set(ownerId, rows);
			};
			const result = await prepare(ctx, id);
			if (result !== "ready") {
				recordSkip(result);
				continue;
			}
			try {
				await destroy(ctx, {
					workspaceId: id,
					deleteBranch: false,
					force: false,
					teardownMode: "best-effort",
					expectedArchivedAt: archivedAt,
					retentionUnchanged: () =>
						(readStoredRetention(ctx.db, ownerId) ?? null) === configured,
					expectedOwnerId: ownerId,
					keepUnsavedWork: true,
				});
				deleted++;
			} catch (err) {
				recordSkip("failed");
				console.warn(
					"[archived-workspace-cleanup] kept an archived workspace",
					{ workspaceId: id, err },
				);
			}
		}
		skippedArchives.set(ctx.db, skipped);
		if (deleted > 0) {
			console.log(
				`[archived-workspace-cleanup] deleted ${deleted} archived workspace(s)`,
			);
		}
		return deleted;
	} finally {
		runningHosts.delete(ctx);
	}
}
