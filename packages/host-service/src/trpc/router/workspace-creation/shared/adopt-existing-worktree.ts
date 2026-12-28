import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, ne, or } from "drizzle-orm";
import { workspaces } from "../../../../db/schema";
import type { HostServiceContext } from "../../../../types";
import {
	assertWorkspaceOwner,
	isUserArchived,
	notTombstoned,
} from "../../../../workspaces/archive-state";
import {
	type CloudShapedWorkspace,
	deleteLocalWorkspace,
	findLiveWorkspaceAtPath,
	getLocalWorkspace,
	insertLocalWorkspace,
	toCloudShape,
	unarchiveLocalWorkspace,
	updateLocalWorkspace,
	type WorkspaceStoreContext,
} from "../../../../workspaces/local-workspace-store";
import { gitConfigWrite } from "../../git/utils/config-write";
import { isWorktreeBeingDeleted } from "../../workspace-cleanup/worktrees-being-deleted";
import { requireLocalProject } from "./local-project";
import { requireIndependentWorktree } from "./require-independent-worktree";
import type { GitClient } from "./types";
import { normalizeWorktreePath } from "./worktree-list";
import { resolveWorktreePathCase } from "./worktree-paths";

// Workspaces have no cloud mirror since local-first (#5731); the host's own
// cloud-compatible row shape is the response type.
export type AdoptedWorkspace = CloudShapedWorkspace;

export interface AdoptExistingWorktreeArgs {
	ctx: HostServiceContext;
	git: GitClient;
	projectId: string;
	branch: string;
	worktreePath: string;
	workspaceName: string;
	baseBranch?: string;
	/** v1→v2 migration relinks to a known cloud id; other callers leave undefined. */
	existingWorkspaceId?: string;
	/** Optimistic-UI idempotency key; becomes the row id when creating fresh. */
	idempotencyId?: string;
	/** Task link recorded on the row; ignored on relink. */
	taskId?: string;
	/** Applied only when a NEW row is inserted; adopted rows keep their tags. */
	tags?: string[];
}

export interface AdoptExistingWorktreeResult {
	workspace: AdoptedWorkspace;
	/** True when an existing row was reused; false when a new row was
	 *  created in this call. Used by `workspaces.create` to decide whether
	 *  to dispatch setup terminal + sugar agents. */
	alreadyExists: boolean;
}

/**
 * Register a workspace for a worktree that already exists on disk. Owns
 * all the stale-row hygiene (relink by branch, relink-on-rename by path,
 * conflict cleanup) so callers don't reinvent it.
 *
 * Fully local — the host's own table is authoritative and workspaces have
 * no cloud mirror.
 *
 * Cross-project safety is the caller's responsibility — only pass a
 * `worktreePath` that came from `git worktree list` on this project's
 * `git`. A path registered against a different repo's git dir won't be
 * detected here and will silently land as a row in the wrong project.
 */
export async function adoptExistingWorktree(
	args: AdoptExistingWorktreeArgs,
): Promise<AdoptExistingWorktreeResult> {
	const {
		ctx,
		git,
		projectId,
		branch,
		workspaceName,
		baseBranch,
		existingWorkspaceId,
		idempotencyId,
		taskId,
		tags,
	} = args;
	const project = requireLocalProject(ctx, projectId);
	const worktreePath = await resolveWorktreePathCase(args.worktreePath);
	requireIndependentWorktree(project.repoPath, worktreePath);
	if (isWorktreeBeingDeleted(worktreePath)) {
		throw new TRPCError({
			code: "CONFLICT",
			message: `The worktree for ${branch} is still being deleted. Try again once the delete finishes.`,
		});
	}
	if (existingWorkspaceId) {
		const existing = getLocalWorkspace(ctx.db, existingWorkspaceId);
		if (
			existing?.type === "local" ||
			(existing && existing.projectId !== projectId)
		) {
			throw new TRPCError({
				code: "CONFLICT",
				message: "This workspace cannot be relinked to a worktree.",
			});
		}
		if (existing) assertWorkspaceOwner(existing, ctx.userId);
		if (existing)
			requireIndependentWorktree(project.repoPath, existing.worktreePath);
	}
	const store: WorkspaceStoreContext = {
		db: ctx.db,
		eventBus: ctx.eventBus,
		api: ctx.api,
		organizationId: ctx.organizationId,
		clientMachineId: ctx.clientMachineId,
		telemetryOff: ctx.telemetryOff,
		userId: ctx.userId,
	};

	if (existingWorkspaceId) {
		await recordBaseBranch(git, branch, baseBranch);
		deleteLocalWorkspaceConflicts(store, {
			projectId,
			worktreePath,
			branch,
			keepWorkspaceId: existingWorkspaceId,
			repoPath: project.repoPath,
		});
		const existing = getLocalWorkspace(ctx.db, existingWorkspaceId);
		if (existing) {
			const updated =
				updateLocalWorkspace(store, existingWorkspaceId, {
					projectId,
					worktreePath,
					branch,
				}) ?? existing;
			return {
				workspace: toCloudShape(updated, ctx.organizationId),
				alreadyExists: true,
			};
		}
		const inserted = insertLocalWorkspace(store, {
			id: existingWorkspaceId,
			projectId,
			worktreePath,
			branch,
			name: workspaceName,
			taskId: taskId ?? null,
			tags,
		});
		return {
			workspace: toCloudShape(inserted, ctx.organizationId),
			alreadyExists: true,
		};
	}

	const match = findLiveWorkspaceAtPath(
		ctx.db,
		worktreePath,
		and(eq(workspaces.projectId, projectId), eq(workspaces.type, "worktree")),
	);
	const existingByPath = match && getLocalWorkspace(ctx.db, match.id);
	if (existingByPath && isUserArchived(existingByPath))
		assertWorkspaceOwner(existingByPath, ctx.userId);
	if (existingByPath?.branch === branch) {
		const moved =
			existingByPath.worktreePath === worktreePath
				? existingByPath
				: (updateLocalWorkspace(store, existingByPath.id, { worktreePath }) ??
					existingByPath);
		await recordBaseBranch(git, branch, baseBranch);
		// Adopting a workspace the user archived is using it again.
		const row = isUserArchived(moved)
			? (unarchiveLocalWorkspace(store, moved.id, "workspace-create") ?? moved)
			: moved;
		return {
			workspace: toCloudShape(row, ctx.organizationId),
			alreadyExists: true,
		};
	}

	// Same path, different branch — the branch was renamed in place.
	if (existingByPath) {
		deleteLocalWorkspaceConflicts(store, {
			projectId,
			worktreePath,
			branch,
			keepWorkspaceId: existingByPath.id,
			repoPath: project.repoPath,
		});
		if (isUserArchived(existingByPath)) {
			unarchiveLocalWorkspace(store, existingByPath.id, "workspace-create");
		}
		const updated = updateLocalWorkspace(store, existingByPath.id, {
			branch,
			worktreePath,
		});
		await recordBaseBranch(git, branch, baseBranch);
		if (updated) {
			return {
				workspace: toCloudShape(updated, ctx.organizationId),
				alreadyExists: true,
			};
		}
	}

	// Fresh registration. Mint the id up front so conflict cleanup can
	// exclude it, then insert locally.
	const id = idempotencyId ?? randomUUID();
	await recordBaseBranch(git, branch, baseBranch);
	deleteLocalWorkspaceConflicts(store, {
		projectId,
		worktreePath,
		branch,
		keepWorkspaceId: id,
		repoPath: project.repoPath,
	});

	let inserted: ReturnType<typeof insertLocalWorkspace>;
	try {
		inserted = insertLocalWorkspace(store, {
			id,
			projectId,
			worktreePath,
			branch,
			name: workspaceName,
			taskId: taskId ?? null,
			tags,
		});
	} catch (err) {
		throw new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: `Failed to persist workspace locally: ${err instanceof Error ? err.message : String(err)}`,
		});
	}

	return {
		workspace: toCloudShape(inserted, ctx.organizationId),
		alreadyExists: false,
	};
}

/**
 * Drop rows that claim this (branch or path) other than the surviving id.
 * They are superseded duplicates.
 */
function deleteLocalWorkspaceConflicts(
	store: WorkspaceStoreContext,
	args: {
		projectId: string;
		worktreePath: string;
		branch: string;
		keepWorkspaceId: string;
		repoPath: string;
	},
): void {
	const conflicts = store.db
		.select({
			id: workspaces.id,
			worktreePath: workspaces.worktreePath,
			createdByUserId: workspaces.createdByUserId,
		})
		.from(workspaces)
		.where(
			and(
				eq(workspaces.projectId, args.projectId),
				eq(workspaces.type, "worktree"),
				or(
					eq(workspaces.branch, args.branch),
					eq(workspaces.worktreePath, args.worktreePath),
				),
				ne(workspaces.id, args.keepWorkspaceId),
				// Tombstones aren't phantoms — same-branch history must survive
				// re-creating a workspace on that branch.
				notTombstoned,
			),
		)
		.all();
	const removable = conflicts.filter(
		(conflict) =>
			normalizeWorktreePath(conflict.worktreePath) !==
			normalizeWorktreePath(args.repoPath),
	);
	for (const conflict of removable)
		assertWorkspaceOwner(conflict, store.userId);
	for (const conflict of removable) deleteLocalWorkspace(store, conflict.id);
}

async function recordBaseBranch(
	git: GitClient,
	branch: string,
	baseBranch: string | undefined,
): Promise<void> {
	if (!baseBranch) return;
	await gitConfigWrite(git as Parameters<typeof gitConfigWrite>[0], [
		"config",
		`branch.${branch}.base`,
		baseBranch,
	]).catch((err) => {
		console.warn(
			`[adoptExistingWorktree] failed to record base branch ${baseBranch}:`,
			err,
		);
	});
}
