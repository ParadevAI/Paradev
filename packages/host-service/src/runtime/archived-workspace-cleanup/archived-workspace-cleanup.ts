import { closeSync, openSync, statSync } from "node:fs";
import { and, eq, isNull } from "drizzle-orm";
import type { HostDb } from "../../db";
import { hostSettings, projects, workspaces } from "../../db/schema";
import { destroyWorkspace } from "../../trpc/router/workspace-cleanup";
import { cleanupGitOps } from "../../trpc/router/workspace-cleanup/git-ops";
import { isLocalCheckoutWorkspace } from "../../trpc/router/workspace-cleanup/is-local-checkout-workspace";
import type { HostServiceContext } from "../../types";
import { userArchived } from "../../workspaces/archive-state";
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
export const DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS: ArchivedWorkspaceRetentionHours = 24;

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

function readStoredRetention(db: HostDb) {
	return db
		.select({ days: hostSettings.archivedWorkspaceRetentionDays })
		.from(hostSettings)
		.where(eq(hostSettings.id, 1))
		.get()?.days;
}

export function getArchivedWorkspaceRetentionHours(
	db: HostDb,
): ArchivedWorkspaceRetentionHours {
	return storedValueToRetentionHours(readStoredRetention(db));
}

// Opening in append mode creates the marker once and preserves its timestamp on restart.
export function archiveDefaultChangedAt(dbPath: string): number {
	const marker = `${dbPath}.one-day-retention`;
	try {
		closeSync(openSync(marker, "a", 0o600));
		return statSync(marker).mtimeMs;
	} catch (error) {
		console.warn("[host-service] keeping the previous archive default", error);
		return Number.POSITIVE_INFINITY;
	}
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
	rows: { id: string; archivedAt: number | null }[],
	now: number,
	retentionHours: number = DEFAULT_ARCHIVED_WORKSPACE_RETENTION_HOURS,
): ArchivedRow[] {
	const cutoff =
		now - Math.max(retentionHours * HOUR_MS, ARCHIVE_STOP_GRACE_MS);
	return rows.filter(
		(row): row is ArchivedRow =>
			row.archivedAt !== null && row.archivedAt <= cutoff,
	);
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

/**
 * Deletes user-archived workspaces archived longer ago than the host's
 * retention setting. Keeps the branch and saves uncommitted changes to
 * `archivedChangesRef(workspaceId)` first.
 */
export async function runArchivedWorkspaceCleanup(
	ctx: HostServiceContext,
	{
		now = Date.now(),
		defaultChangedAt = 0,
		destroy = destroyWorkspace,
		prepare = prepareArchivedWorkspaceForDelete,
	}: {
		now?: number;
		defaultChangedAt?: number;
		destroy?: typeof destroyWorkspace;
		prepare?: typeof prepareArchivedWorkspaceForDelete;
	} = {},
): Promise<number> {
	if (runningHosts.has(ctx)) return 0;
	runningHosts.add(ctx);
	try {
		// A soft-deleted project keeps its workspaces until the project purge.
		const rows = ctx.db
			.select({ id: workspaces.id, archivedAt: workspaces.archivedAt })
			.from(workspaces)
			.leftJoin(projects, eq(projects.id, workspaces.projectId))
			.where(and(userArchived, isNull(projects.deletedAt)))
			.all();
		const stored = readStoredRetention(ctx.db);
		let deleted = 0;
		for (const { id, archivedAt } of selectExpiredArchivedWorkspaces(
			rows,
			now,
			storedValueToRetentionHours(stored),
		)) {
			if (
				stored == null &&
				archivedAt < defaultChangedAt &&
				now - archivedAt < 72 * HOUR_MS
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
					keepUnsavedWork: true,
				});
				deleted++;
			} catch (err) {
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
