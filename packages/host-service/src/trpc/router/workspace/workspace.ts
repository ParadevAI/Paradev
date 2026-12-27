import { basename } from "node:path";
import { workspaceTagsInputSchema } from "@superset/shared/workspace-tags";
import { TRPCError } from "@trpc/server";
import { eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { projects, workspaces } from "../../../db/schema";
import { getProjectIncludingDeleted } from "../../../projects/local-project-store";
import { isMissingPath } from "../../../runtime/path-state";
import {
	ARCHIVE_WORKSPACE_SOURCES,
	UNARCHIVE_WORKSPACE_SOURCES,
} from "../../../workspaces/archive-sources";
import {
	type ArchiveState,
	isTombstoned,
	isUserArchived,
	notTombstoned,
} from "../../../workspaces/archive-state";
import {
	archiveLocalWorkspace,
	getLocalWorkspace,
	getWorkspaceTags,
	getWorkspaceTagsByWorkspaceId,
	toCloudShape,
	unarchiveLocalWorkspace,
	updateLocalWorkspace,
} from "../../../workspaces/local-workspace-store";
import { cancelAndWaitWorkspaceTitleCommit } from "../../../workspaces/workspace-title-jobs";
import { protectedProcedure, router } from "../../index";
import { resolveWorktreePath } from "../git/utils/resolve-worktree";
import { destroyOwnedWorkspace } from "../workspace-cleanup";

export const workspaceRouter = router({
	get: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(({ ctx, input }) => {
			const localWorkspace = ctx.db.query.workspaces
				.findFirst({ where: eq(workspaces.id, input.id) })
				.sync();

			if (!localWorkspace) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Workspace not found",
				});
			}

			return {
				...localWorkspace,
				worktreeExists: !isMissingPath(localWorkspace.worktreePath),
			};
		}),

	/**
	 * The repositories a workspace holds, primary first. A workspace holds one
	 * repository, at its root, until multi-repo workspaces land; the shape is
	 * the one they will return.
	 */
	repositories: protectedProcedure
		.input(z.object({ workspaceId: z.string() }))
		.query(({ ctx, input }) => {
			const workspace = ctx.db.query.workspaces
				.findFirst({ where: eq(workspaces.id, input.workspaceId) })
				.sync();
			if (!workspace) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Workspace not found",
				});
			}
			const project = workspace.projectId
				? getProjectIncludingDeleted(ctx.db, workspace.projectId)
				: undefined;
			return [
				{
					id: workspace.id,
					path: ".",
					name: basename(project?.repoPath ?? workspace.worktreePath),
					primary: true,
				},
			];
		}),

	/**
	 * Authoritative list of this host's workspaces, served entirely from
	 * host.db — works with zero cloud availability. Rows are shaped like
	 * cloud rows (plus local extras) so consumers of either read path agree.
	 * Tombstones come with `includeArchived`, user-archived rows with
	 * `includeUserArchived`: released clients read any stamp as deleted.
	 */
	list: protectedProcedure
		.input(
			z
				.object({
					includeArchived: z.boolean().default(false),
					includeUserArchived: z.boolean().default(false),
				})
				.optional(),
		)
		.query(({ ctx, input }) => {
			const deletedProjectIds = new Set(
				ctx.db
					.select({ id: projects.id })
					.from(projects)
					.where(isNotNull(projects.deletedAt))
					.all()
					.map((project) => project.id),
			);
			const rows = input?.includeArchived
				? ctx.db
						.select()
						.from(workspaces)
						.all()
						.filter(
							(row) =>
								(!row.projectId || !deletedProjectIds.has(row.projectId)) &&
								(input.includeUserArchived || !isUserArchived(row)),
						)
				: ctx.db
						.select()
						.from(workspaces)
						.where(
							input?.includeUserArchived
								? notTombstoned
								: isNull(workspaces.archivedAt),
						)
						.all();
			const projectNameById = new Map(
				ctx.db
					.select({
						id: projects.id,
						name: projects.name,
						repoPath: projects.repoPath,
					})
					.from(projects)
					.all()
					.map((project) => [
						project.id,
						project.name || basename(project.repoPath),
					]),
			);
			// Tags are the caller's own: on a shared host each user files the
			// same workspaces into their own folders.
			const tagsByWorkspaceId = getWorkspaceTagsByWorkspaceId(
				ctx.db,
				rows.map((row) => row.id),
				ctx.userId,
			);
			return rows.map((row) => ({
				...toCloudShape(row, ctx.organizationId),
				tags: tagsByWorkspaceId.get(row.id) ?? [],
				worktreePath: row.worktreePath,
				// Tombstones' worktrees are gone by definition; stat-checking an
				// unbounded, forever-growing archive on every poll adds up.
				worktreeExists: isTombstoned(row)
					? false
					: !isMissingPath(row.worktreePath),
				projectName: row.projectId
					? (projectNameById.get(row.projectId) ?? null)
					: null,
				// Host-only: the frozen cloud shape never had an activity signal.
				lastActivityAt: row.lastActivityAt,
				archivedAt: row.archivedAt,
				archiveReason: row.archiveReason,
			}));
		}),

	/**
	 * Rename / branch-repoint / task-link update, local-first: the host.db
	 * row commits and broadcasts immediately; the cloud mirror push is
	 * best-effort (the reconciler retries when unreachable). `branch` only
	 * re-points the record — callers rename the git branch themselves.
	 */
	update: protectedProcedure
		.input(
			z.object({
				id: z.string().uuid(),
				name: z.string().min(1).optional(),
				branch: z.string().min(1).optional(),
				taskId: z.string().uuid().nullable().optional(),
				tags: workspaceTagsInputSchema.optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const current = ctx.db.query.workspaces
				.findFirst({ where: eq(workspaces.id, input.id) })
				.sync();
			if (!current) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Workspace not found",
				});
			}
			const patch: {
				name?: string;
				branch?: string;
				taskId?: string | null;
				tags?: string[];
			} = {};
			if (input.name !== undefined) patch.name = input.name;
			if (input.branch !== undefined) patch.branch = input.branch;
			if (input.taskId !== undefined) patch.taskId = input.taskId;
			if (input.tags !== undefined) patch.tags = input.tags;
			if (Object.keys(patch).length === 0) {
				return {
					...toCloudShape(current, ctx.organizationId),
					tags: getWorkspaceTags(ctx.db, current.id, ctx.userId),
				};
			}
			if (patch.name !== undefined || patch.branch !== undefined)
				await cancelAndWaitWorkspaceTitleCommit(ctx.db, input.id);
			const updated = updateLocalWorkspace(
				{ db: ctx.db, eventBus: ctx.eventBus, userId: ctx.userId },
				input.id,
				patch,
			);
			if (!updated) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Workspace not found",
				});
			}
			// Linking a task to a workspace starts work on it — move it to
			// In Progress. Best-effort cloud call; the update never blocks.
			if (typeof input.taskId === "string") {
				const taskId = input.taskId;
				void ctx.api.task.start.mutate({ id: taskId }).catch((err) => {
					console.warn(
						`[workspace.update] failed to mark task ${taskId} as started:`,
						err,
					);
				});
			}
			return {
				...toCloudShape(updated, ctx.organizationId),
				tags: getWorkspaceTags(ctx.db, updated.id, ctx.userId),
			};
		}),

	// Workspaces are host-owned now; the cloud list it proxied is gone. Kept as
	// an empty read so released clients that still call it don't error.
	gitStatus: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ ctx, input }) => {
			const worktreePath = resolveWorktreePath(ctx, input.id);
			const git = await ctx.git(worktreePath);
			const status = await git.status();

			return {
				workspaceId: input.id,
				branch: status.current,
				files: status.files.map((f) => ({
					path: f.path,
					index: f.index,
					workingDir: f.working_dir,
				})),
				isClean: status.isClean(),
			};
		}),

	delete: protectedProcedure
		.input(
			z.object({ id: z.string(), deleteBranch: z.boolean().default(false) }),
		)
		.mutation(async ({ ctx, input }) => {
			if (input.deleteBranch) {
				const local = getLocalWorkspace(ctx.db, input.id);
				if (local && isTombstoned(local)) {
					throw new TRPCError({
						code: "CONFLICT",
						message:
							"This workspace was already deleted. Its branch name may have been reused.",
					});
				}
			}
			// Legacy external surface used by CLI/SDK/MCP. Preserve its
			// non-interactive contract while reusing the v2 cleanup path:
			// force covers the git semantics (no dirty-worktree prompt), but
			// teardown still runs — a failure lands in `warnings` since there
			// is nobody to prompt for a force-retry (#6174).
			return destroyOwnedWorkspace(ctx, {
				workspaceId: input.id,
				deleteBranch: input.deleteBranch,
				force: true,
				teardownMode: "best-effort",
			});
		}),

	/**
	 * Reversible "Archive": stamps `archivedAt` with reason "user" so the
	 * workspace leaves the sidebar, and nothing else — no worktree, branch,
	 * or terminal work; the archived-workspace stop suspends its ptys and
	 * closes its chats once the undo window has passed. Same columns as `destroy`'s
	 * tombstone, told apart by the reason (see workspaces/archive-state.ts).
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
