import { and, eq, isNull } from "drizzle-orm";
import type { HostDb } from "../../db";
import {
	hostSettings,
	projects,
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

// The settings column holds days, and 1 hour is no whole day. Hosts that only
// know 0, 3 and 7 read -1 and 1 as unknown and keep the 3 day default.
const ONE_HOUR_STORED_VALUE = -1;

export function retentionHoursToStoredValue(
	hours: ArchivedWorkspaceRetentionHours,
): number {
	return hours === 1 ? ONE_HOUR_STORED_VALUE : hours / 24;
}

export function storedValueToRetentionHours(
	stored: number | null | undefined,
): ArchivedWorkspaceRetentionHours {
	if (stored === ONE_HOUR_STORED_VALUE) return 1;
	if (stored === null || stored === undefined) {
		return DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS;
	}
	return (
		ARCHIVED_WORKSPACE_RETENTION_HOUR_OPTIONS.find(
			(hours) => hours === stored * 24,
		) ?? DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS
	);
}

export function readStoredRetention(db: HostDb) {
	return db
		.select({ days: hostSettings.archivedWorkspaceRetentionDays })
		.from(hostSettings)
		.where(eq(hostSettings.id, 1))
		.get()?.days;
}

export function getArchivedWorkspaceRetentionHours(db: HostDb) {
	return storedValueToRetentionHours(readStoredRetention(db));
}

export function listArchiveDefaults(db: HostDb) {
	return db
		.select({
			id: workspaces.id,
			archivedAt: workspaces.archivedAt,
			hours: workspaceArchiveDefaults.retentionHours,
		})
		.from(workspaces)
		.leftJoin(projects, eq(projects.id, workspaces.projectId))
		.leftJoin(
			workspaceArchiveDefaults,
			and(
				eq(workspaceArchiveDefaults.workspaceId, workspaces.id),
				eq(workspaceArchiveDefaults.archivedAt, workspaces.archivedAt),
			),
		)
		.where(and(userArchived, isNull(projects.deletedAt)))
		.all()
		.map((row) => ({ ...row, hours: row.hours ?? PREVIOUS_DEFAULT_HOURS }));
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

export function selectExpiredArchivedWorkspaces(
	rows: { id: string; archivedAt: number | null; hours?: number }[],
	now: number,
	retentionHours: number | null = null,
): ArchivedRow[] {
	return rows.filter((row): row is ArchivedRow => {
		const hours =
			retentionHours ?? row.hours ?? DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS;
		return (
			row.archivedAt !== null &&
			row.archivedAt <= now - Math.max(hours * HOUR_MS, ARCHIVE_STOP_GRACE_MS)
		);
	});
}

/**
 * Saves a worktree's uncommitted changes, or checks that a session has none.
 * False keeps the workspace without starting a delete that would fail.
 */
export async function prepareArchivedWorkspaceForDelete(
	ctx: HostServiceContext,
	workspaceId: string,
): Promise<boolean> {
	const { local, project, sharesProjectCheckout } =
		await isLocalCheckoutWorkspace(ctx, workspaceId);
	if (!local) return false;
	if (sharesProjectCheckout) return true;
	if (isMissingPath(local.worktreePath, { followSymlinks: false })) return true;
	try {
		const gitEnv = await cleanupGitOps.resolveGitEnv(ctx, local.worktreePath);
		if (local.type === "session") {
			const state = await cleanupGitOps.readWorktreeState({
				worktreePath: local.worktreePath,
				gitEnv,
				failOnUnknownCommits: true,
			});
			return !state.hasChanges && !state.hasUnpushedCommits;
		}
		if (!project || isMissingPath(project.repoPath)) return false;
		await cleanupGitOps.saveUncommittedChanges({
			worktreePath: local.worktreePath,
			gitEnv,
			ref: archivedChangesRef(workspaceId),
			message: archivedChangesMessage(local.branch),
		});
		return true;
	} catch (err) {
		console.warn("[archived-workspace-cleanup] kept an archived workspace", {
			workspaceId,
			err,
		});
		return false;
	}
}

const runningHosts = new WeakSet<HostServiceContext>();

// A failed delete restores its row, which stops the archive again, and every
// stop runs this cleanup. Without a pause between tries that loops nonstop.
const failedDeletes = new WeakMap<
	HostServiceContext,
	Map<string, { archivedAt: number; failedAt: number }>
>();

/**
 * Deletes user-archived workspaces archived longer ago than the host's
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
		const stored = readStoredRetention(ctx.db);
		const configured =
			stored == null ? null : storedValueToRetentionHours(stored);
		let deleted = 0;
		const failed = failedDeletes.get(ctx) ?? new Map();
		failedDeletes.set(ctx, failed);
		for (const { id, archivedAt } of selectExpiredArchivedWorkspaces(
			listArchiveDefaults(ctx.db),
			now,
			configured,
		)) {
			const last = failed.get(id);
			if (
				last?.archivedAt === archivedAt &&
				now - last.failedAt < ARCHIVED_WORKSPACE_CLEANUP_INTERVAL_MS
			)
				continue;
			if (!(await prepare(ctx, id))) continue;
			try {
				await destroy(ctx, {
					workspaceId: id,
					deleteBranch: false,
					force: false,
					teardownMode: "best-effort",
					expectedArchivedAt: archivedAt,
					retentionUnchanged: () => readStoredRetention(ctx.db) === stored,
					keepUnsavedWork: true,
				});
				failed.delete(id);
				deleted++;
			} catch (err) {
				failed.set(id, { archivedAt, failedAt: now });
				console.warn(
					"[archived-workspace-cleanup] kept an archived workspace",
					{ workspaceId: id, err },
				);
			}
		}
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
