import { and, eq } from "drizzle-orm";
import { workspaces } from "../db/schema";
import { resolveWorktreePathCase } from "../trpc/router/workspace-creation/shared/worktree-paths";
import { isTombstoned, notTombstoned } from "../workspaces/archive-state";
import {
	getLocalWorkspace,
	updateLocalWorkspace,
	type WorkspaceStoreContext,
} from "../workspaces/local-workspace-store";

export async function repairWorktreePathCase(ctx: WorkspaceStoreContext) {
	const rows = ctx.db
		.select({ id: workspaces.id, worktreePath: workspaces.worktreePath })
		.from(workspaces)
		.where(and(eq(workspaces.type, "worktree"), notTombstoned))
		.all();
	for (const row of rows) {
		const worktreePath = await resolveWorktreePathCase(row.worktreePath);
		if (worktreePath === row.worktreePath) continue;

		const current = getLocalWorkspace(ctx.db, row.id);
		if (current?.worktreePath !== row.worktreePath || isTombstoned(current)) {
			continue;
		}
		updateLocalWorkspace(ctx, row.id, { worktreePath });
	}
}
