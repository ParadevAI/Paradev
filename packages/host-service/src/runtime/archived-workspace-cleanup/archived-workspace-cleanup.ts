import { and, eq, isNull } from "drizzle-orm";
import { hostSettings, projects, workspaces } from "../../db/schema";
import { destroyWorkspace } from "../../trpc/router/workspace-cleanup";
import type { HostServiceContext } from "../../types";
import { isUserArchived, userArchived } from "../../workspaces/archive-state";
import { getLocalWorkspace } from "../../workspaces/local-workspace-store";

const DAY_MS = 24 * 60 * 60 * 1000;
export const ARCHIVED_WORKSPACE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

export function selectExpiredArchivedWorkspaces(
	rows: { id: string; archivedAt: number | null }[],
	retentionDays: number | null,
	now: number,
): string[] {
	if (retentionDays === null) return [];
	const cutoff = now - retentionDays * DAY_MS;
	return rows
		.filter((row) => row.archivedAt !== null && row.archivedAt <= cutoff)
		.map((row) => row.id);
}

let running = false;

/**
 * Deletes user-archived workspaces older than the host's retention setting.
 * Never forced and never deletes the branch: a worktree with uncommitted
 * changes or unpushed commits stays archived.
 */
export async function runArchivedWorkspaceCleanup(
	ctx: HostServiceContext,
	{
		now = Date.now(),
		destroy = destroyWorkspace,
	}: { now?: number; destroy?: typeof destroyWorkspace } = {},
): Promise<number> {
	if (running) return 0;
	running = true;
	try {
		const retentionDays =
			ctx.db
				.select({ days: hostSettings.archivedWorkspaceRetentionDays })
				.from(hostSettings)
				.get()?.days ?? null;
		// A soft-deleted project keeps its workspaces until the project purge.
		const rows = ctx.db
			.select({ id: workspaces.id, archivedAt: workspaces.archivedAt })
			.from(workspaces)
			.leftJoin(projects, eq(projects.id, workspaces.projectId))
			.where(and(userArchived, isNull(projects.deletedAt)))
			.all();
		let deleted = 0;
		for (const id of selectExpiredArchivedWorkspaces(
			rows,
			retentionDays,
			now,
		)) {
			const row = getLocalWorkspace(ctx.db, id);
			if (!row || !isUserArchived(row)) continue;
			try {
				await destroy(ctx, {
					workspaceId: id,
					deleteBranch: false,
					force: false,
					teardownMode: "best-effort",
				});
				deleted++;
			} catch (err) {
				console.warn(
					"[archived-workspace-cleanup] kept an archived workspace",
					{
						workspaceId: id,
						err,
					},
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
		running = false;
	}
}
