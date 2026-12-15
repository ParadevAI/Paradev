import { and, eq, isNull } from "drizzle-orm";
import { projects, workspaces } from "../../db/schema";
import { destroyWorkspace } from "../../trpc/router/workspace-cleanup";
import { cleanupGitOps } from "../../trpc/router/workspace-cleanup/git-ops";
import { isLocalCheckoutWorkspace } from "../../trpc/router/workspace-cleanup/is-local-checkout-workspace";
import type { HostServiceContext } from "../../types";
import { userArchived } from "../../workspaces/archive-state";
import {
	archivedChangesMessage,
	archivedChangesRef,
} from "../git/save-uncommitted-changes";
import { isMissingPath } from "../path-state";

const DAY_MS = 24 * 60 * 60 * 1000;
export const ARCHIVED_WORKSPACE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
export const ARCHIVED_WORKSPACE_RETENTION_DAYS = 15;

interface ArchivedRow {
	id: string;
	archivedAt: number;
}

export function selectExpiredArchivedWorkspaces(
	rows: { id: string; archivedAt: number | null }[],
	now: number,
): ArchivedRow[] {
	const cutoff = now - ARCHIVED_WORKSPACE_RETENTION_DAYS * DAY_MS;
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
 * Deletes user-archived workspaces archived more than
 * ARCHIVED_WORKSPACE_RETENTION_DAYS ago. Keeps the branch and saves
 * uncommitted changes to `archivedChangesRef(workspaceId)` first.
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
		// A soft-deleted project keeps its workspaces until the project purge.
		const rows = ctx.db
			.select({ id: workspaces.id, archivedAt: workspaces.archivedAt })
			.from(workspaces)
			.leftJoin(projects, eq(projects.id, workspaces.projectId))
			.where(and(userArchived, isNull(projects.deletedAt)))
			.all();
		let deleted = 0;
		for (const { id, archivedAt } of selectExpiredArchivedWorkspaces(
			rows,
			now,
		)) {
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
