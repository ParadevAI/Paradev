import { and, eq, isNull } from "drizzle-orm";
import {
	DEFAULT_ARCHIVED_WORKSPACE_RETENTION_DAYS,
	hostSettings,
	projects,
	workspaces,
} from "../../db/schema";
import { destroyWorkspace } from "../../trpc/router/workspace-cleanup";
import { cleanupGitOps } from "../../trpc/router/workspace-cleanup/git-ops";
import { isLocalCheckoutWorkspace } from "../../trpc/router/workspace-cleanup/is-local-checkout-workspace";
import type { HostServiceContext } from "../../types";
import { userArchived } from "../../workspaces/archive-state";

const DAY_MS = 24 * 60 * 60 * 1000;
export const ARCHIVED_WORKSPACE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

interface ArchivedRow {
	id: string;
	archivedAt: number;
}

export function selectExpiredArchivedWorkspaces(
	rows: { id: string; archivedAt: number | null }[],
	retentionDays: number | null,
	now: number,
): ArchivedRow[] {
	if (retentionDays === null) return [];
	const cutoff = now - retentionDays * DAY_MS;
	return rows.filter(
		(row): row is ArchivedRow =>
			row.archivedAt !== null && row.archivedAt <= cutoff,
	);
}

/** False when deleting could lose work, or when the git state is unknown. */
export async function hasNoUnsavedWork(
	ctx: HostServiceContext,
	workspaceId: string,
): Promise<boolean> {
	const { local, sharesProjectCheckout } = await isLocalCheckoutWorkspace(
		ctx,
		workspaceId,
	);
	if (!local) return false;
	if (sharesProjectCheckout) return true;
	try {
		const gitEnv = await cleanupGitOps.resolveGitEnv(ctx, local.worktreePath);
		const state = await cleanupGitOps.readWorktreeState({
			worktreePath: local.worktreePath,
			gitEnv,
			failOnUnknownCommits: true,
		});
		return !state.hasChanges && !state.hasUnpushedCommits;
	} catch {
		return false;
	}
}

const runningHosts = new WeakSet<HostServiceContext>();

/**
 * Deletes user-archived workspaces older than the host's retention setting.
 * Never forced and never deletes the branch. A workspace with uncommitted
 * changes or unpushed commits stays archived.
 */
export async function runArchivedWorkspaceCleanup(
	ctx: HostServiceContext,
	{
		now = Date.now(),
		destroy = destroyWorkspace,
		isSafeToDelete = hasNoUnsavedWork,
	}: {
		now?: number;
		destroy?: typeof destroyWorkspace;
		isSafeToDelete?: typeof hasNoUnsavedWork;
	} = {},
): Promise<number> {
	if (runningHosts.has(ctx)) return 0;
	runningHosts.add(ctx);
	try {
		const settings = ctx.db
			.select({ days: hostSettings.archivedWorkspaceRetentionDays })
			.from(hostSettings)
			.get();
		const retentionDays = settings
			? settings.days
			: DEFAULT_ARCHIVED_WORKSPACE_RETENTION_DAYS;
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
			retentionDays,
			now,
		)) {
			if (!(await isSafeToDelete(ctx, id))) continue;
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
