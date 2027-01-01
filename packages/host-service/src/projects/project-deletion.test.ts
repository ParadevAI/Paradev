import { Database } from "bun:sqlite";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../db";
import * as schema from "../db/schema";
import {
	projects,
	terminalAgentBindings,
	terminalSessions,
	workspaces,
} from "../db/schema";
import { runArchivedWorkspaceReconcile } from "../runtime/archived-workspace-reconcile";
import { createCallerFactory } from "../trpc";
import { projectRouter } from "../trpc/router/project/project";
import { workspaceRouter } from "../trpc/router/workspace/workspace";
import { cleanupGitOps } from "../trpc/router/workspace-cleanup/git-ops";
import type { HostServiceContext } from "../types";
import {
	listDeletedProjects,
	PROJECT_RESTORE_WINDOW_MS,
	purgeDeletedProject,
	purgeExpiredProjects,
	readDeletionImpact,
	restoreProject,
	softDeleteProject,
} from "./project-deletion";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../drizzle");
const PROJECT_ID = "00000000-0000-4000-8000-000000000001";
const root = mkdtempSync(join(tmpdir(), "project-deletion-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const originalGitOps = { ...cleanupGitOps };
afterEach(() => Object.assign(cleanupGitOps, originalGitOps));

function setup() {
	const db = drizzle(new Database(":memory:"), {
		schema,
	}) as unknown as HostDb;
	migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });
	const dir = mkdtempSync(join(root, "case-"));
	const repoPath = join(dir, "repo");
	mkdirSync(repoPath);
	db.insert(projects).values({ id: PROJECT_ID, repoPath, name: "demo" }).run();
	const addWorkspace = (
		id: string,
		values: Partial<typeof workspaces.$inferInsert> = {},
	) => {
		const worktreePath = join(dir, id);
		mkdirSync(worktreePath);
		db.insert(workspaces)
			.values({
				id,
				projectId: PROJECT_ID,
				worktreePath,
				branch: id,
				name: id,
				createdByUserId: "alice",
				...values,
			})
			.run();
		return worktreePath;
	};
	const events: { kind: string; id: string; type: string }[] = [];
	const gitCalls: string[][] = [];
	cleanupGitOps.resolveGitEnv = async () => ({}) as never;
	cleanupGitOps.removeWorktree = async ({ worktreePath, force }) => {
		gitCalls.push(["worktree", "remove", worktreePath, `force=${force}`]);
		rmSync(worktreePath, { recursive: true, force: true });
		return { stillRegistered: false };
	};
	const ctx = {
		db,
		userId: "alice",
		isAuthenticated: true,
		organizationId: "org",
		api: null,

		eventBus: {
			broadcastProjectChanged: (e: { projectId: string; eventType: string }) =>
				events.push({ kind: "project", id: e.projectId, type: e.eventType }),
			broadcastTagFoldersChanged: () => {},
			rememberHardDeletion: (id: string) =>
				events.push({ kind: "workspace", id, type: "purged" }),
			broadcastWorkspaceDeletionCommitted: (id: string) =>
				events.push({ kind: "workspace", id, type: "committed" }),
			broadcastWorkspaceChanged: (e: {
				workspaceId: string;
				eventType: string;
			}) =>
				events.push({
					kind: "workspace",
					id: e.workspaceId,
					type: e.eventType,
				}),
		},
	} as unknown as HostServiceContext;
	const project = () =>
		db.select().from(projects).where(eq(projects.id, PROJECT_ID)).get();
	const workspace = (id: string) =>
		db.select().from(workspaces).where(eq(workspaces.id, id)).get();
	return {
		db,
		ctx,
		repoPath,
		addWorkspace,
		events,
		gitCalls,
		project,
		workspace,
	};
}

describe("soft delete", () => {
	test("rejects the whole project deletion before changing a teammate's archive", async () => {
		const { ctx, addWorkspace, project, workspace, events } = setup();
		addWorkspace("mine");
		addWorkspace("theirs", {
			createdByUserId: "bob",
			archivedAt: 1,
			archiveReason: "user",
		});
		await expect(softDeleteProject(ctx, PROJECT_ID)).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
		expect(project()?.deletedAt).toBeNull();
		expect(workspace("mine")?.archivedAt).toBeNull();
		expect(workspace("theirs")?.archiveReason).toBe("user");
		expect(events).toEqual([]);
	});
	test("the original deleter can undo a pre-upgrade project deletion with multiple owners", () => {
		const { ctx, db, addWorkspace, workspace, project } = setup();
		const deletedAt = 123;
		db.update(projects).set({ deletedAt, deletedByUserId: "alice" }).run();
		for (const owner of ["alice", "bob", null])
			addWorkspace(owner ?? "unknown", {
				createdByUserId: owner,
				archivedAt: deletedAt,
				archiveReason: "deleted",
			});
		addWorkspace("personal", {
			createdByUserId: "bob",
			archivedAt: deletedAt,
			archiveReason: "user",
		});
		addWorkspace("earlier", {
			createdByUserId: "bob",
			archivedAt: 1,
			archiveReason: "deleted",
		});
		expect(() =>
			restoreProject({ ...ctx, userId: "stranger" }, PROJECT_ID),
		).toThrow("Only the workspace owner");
		expect(restoreProject(ctx, PROJECT_ID)?.restoredWorkspaceCount).toBe(3);
		expect(project()?.deletedAt).toBeNull();
		expect(workspace("bob")?.createdByUserId).toBe("bob");
		expect(workspace("unknown")?.archivedAt).toBeNull();
		expect(workspace("earlier")?.archivedAt).toBe(1);
		expect(workspace("personal")?.archiveReason).toBe("user");
	});
	test("only the workspace owner can restore or purge a deleted project", async () => {
		const { ctx, addWorkspace, project } = setup();
		addWorkspace("mine");
		await softDeleteProject(ctx, PROJECT_ID);
		const teammate = { ...ctx, userId: "bob" };
		expect(() => restoreProject(teammate, PROJECT_ID)).toThrow(
			"Only the workspace owner",
		);
		await expect(
			purgeDeletedProject(teammate, PROJECT_ID),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(project()?.deletedAt).toBeNumber();
	});

	test("hides the project and its live workspaces, keeping their files", async () => {
		const { ctx, addWorkspace, events, project, workspace } = setup();
		const live = addWorkspace("live");
		addWorkspace("earlier", { archivedAt: 1, archiveReason: "deleted" });

		const result = await softDeleteProject(ctx, PROJECT_ID);

		expect(result?.deletedAt).toBe(project()?.deletedAt as number);
		expect(project()?.deletedByUserId).toBe("alice");
		expect(workspace("live")?.archivedAt).toBe(project()?.deletedAt as number);
		expect(workspace("earlier")?.archivedAt).toBe(1);
		expect(existsSync(live)).toBe(true);
		expect(events.filter((event) => event.type === "committed")).toEqual([
			{ kind: "workspace", id: "live", type: "committed" },
		]);
		expect(events).toContainEqual({
			kind: "workspace",
			id: "live",
			type: "deleted",
		});
		expect(events).toContainEqual({
			kind: "project",
			id: PROJECT_ID,
			type: "deleted",
		});
	});

	test("deleting twice keeps the first deletion time", async () => {
		const { ctx, project } = setup();
		const first = await softDeleteProject(ctx, PROJECT_ID);
		const second = await softDeleteProject(ctx, PROJECT_ID);
		expect(second?.deletedAt).toBe(first?.deletedAt as number);
		expect(project()?.deletedAt).toBe(first?.deletedAt as number);
	});

	test("an unknown project is a no-op", async () => {
		const { ctx } = setup();
		expect(
			await softDeleteProject(ctx, "00000000-0000-4000-8000-00000000000f"),
		).toBeNull();
	});
});

describe("restore", () => {
	test("an affected owner can undo a legacy mixed project deletion without a recorded deleter", () => {
		const { ctx, db, addWorkspace } = setup();
		db.update(projects).set({ deletedAt: 123, deletedByUserId: null }).run();
		for (const owner of ["alice", "bob"])
			addWorkspace(owner, {
				createdByUserId: owner,
				archivedAt: 123,
				archiveReason: "deleted",
			});
		expect(() =>
			restoreProject({ ...ctx, userId: "other" }, PROJECT_ID),
		).toThrow("Only the workspace owner");
		expect(restoreProject(ctx, PROJECT_ID)?.restoredWorkspaceCount).toBe(2);
	});
	test("brings back only the workspaces deleted with the project", async () => {
		const { ctx, addWorkspace, events, project, workspace } = setup();
		addWorkspace("live");
		addWorkspace("earlier", { archivedAt: 1, archiveReason: "deleted" });
		const gone = addWorkspace("gone");
		await softDeleteProject(ctx, PROJECT_ID);
		rmSync(gone, { recursive: true });

		expect(restoreProject(ctx, PROJECT_ID)).toEqual({
			restoredWorkspaceCount: 1,
		});
		expect(project()?.deletedAt).toBeNull();
		expect(workspace("live")?.archivedAt).toBeNull();
		expect(workspace("earlier")?.archivedAt).toBe(1);
		expect(workspace("gone")?.archivedAt).not.toBeNull();
		expect(events).toContainEqual({
			kind: "project",
			id: PROJECT_ID,
			type: "created",
		});
		expect(events).toContainEqual({
			kind: "workspace",
			id: "live",
			type: "created",
		});
	});

	test("restoring a project that is not deleted changes nothing", () => {
		const { ctx, project } = setup();
		expect(restoreProject(ctx, PROJECT_ID)).toEqual({
			restoredWorkspaceCount: 0,
		});
		expect(project()?.deletedAt).toBeNull();
	});
});

describe("listing", () => {
	test("deleted projects list with their purge time", async () => {
		const { ctx, addWorkspace } = setup();
		addWorkspace("live");
		const { deletedAt } = (await softDeleteProject(ctx, PROJECT_ID)) as {
			deletedAt: number;
		};
		expect(listDeletedProjects(ctx)).toEqual([
			expect.objectContaining({
				id: PROJECT_ID,
				name: "demo",
				deletedByUserId: "alice",
				purgeAt: deletedAt + PROJECT_RESTORE_WINDOW_MS,
				workspaceCount: 1,
			}),
		]);
	});

	test("project.list, project.get and workspace listings hide a deleted project", async () => {
		const { ctx, addWorkspace } = setup();
		addWorkspace("live");
		await softDeleteProject(ctx, PROJECT_ID);
		const projectsApi = createCallerFactory(projectRouter)(ctx);
		const workspacesApi = createCallerFactory(workspaceRouter)(ctx);
		expect(await projectsApi.list()).toEqual([]);
		expect(await projectsApi.get({ projectId: PROJECT_ID })).toBeNull();
		expect(await workspacesApi.list({ includeArchived: true })).toEqual([]);
	});
});

describe("interrupted-delete reconciler", () => {
	function strand(
		addWorkspace: ReturnType<typeof setup>["addWorkspace"],
		id: string,
		{ headBranch = id, archivedAt = Date.now() + 1_000 } = {},
	) {
		const path = addWorkspace(id, { archivedAt, archiveReason: "deleted" });
		mkdirSync(join(path, ".git"));
		writeFileSync(
			join(path, ".git", "HEAD"),
			`ref: refs/heads/${headBranch}\n`,
		);
		return path;
	}

	test("never deletes uncommitted files", async () => {
		const { ctx, addWorkspace, workspace } = setup();
		const dirty = strand(addWorkspace, "dirty");
		cleanupGitOps.readWorktreeState = async () =>
			({ hasChanges: true }) as never;
		await runArchivedWorkspaceReconcile(ctx);
		expect(existsSync(dirty)).toBe(true);
		expect(workspace("dirty")?.archivedAt).toBeNull();
	});

	test("finishes a clean interrupted delete", async () => {
		const { ctx, addWorkspace, workspace } = setup();
		const stranded = strand(addWorkspace, "stranded");
		cleanupGitOps.readWorktreeState = async () =>
			({ hasChanges: false }) as never;
		await runArchivedWorkspaceReconcile(ctx);
		expect(existsSync(stranded)).toBe(false);
		expect(workspace("stranded")?.archivedAt).not.toBeNull();
	});

	test("leaves a folder reused by another branch, made later, or unreadable alone", async () => {
		const { ctx, addWorkspace, workspace, gitCalls } = setup();
		const otherBranch = strand(addWorkspace, "reused", {
			headBranch: "someone-else",
		});
		const madeLater = strand(addWorkspace, "later", { archivedAt: 1 });
		const unreadable = addWorkspace("unreadable", {
			archivedAt: Date.now() + 1_000,
			archiveReason: "deleted",
		});
		cleanupGitOps.readWorktreeState = async () =>
			({ hasChanges: false }) as never;
		await runArchivedWorkspaceReconcile(ctx);
		expect(gitCalls).toEqual([]);
		for (const [id, path] of [
			["reused", otherBranch],
			["later", madeLater],
			["unreadable", unreadable],
		] as const) {
			expect(existsSync(path)).toBe(true);
			expect(workspace(id)?.archivedAt).not.toBeNull();
		}
	});

	test("leaves a deleted project's worktrees alone", async () => {
		const { ctx, addWorkspace, workspace } = setup();
		const live = addWorkspace("live");
		await softDeleteProject(ctx, PROJECT_ID);
		await runArchivedWorkspaceReconcile(ctx);
		expect(workspace("live")?.archivedAt).not.toBeNull();
		expect(existsSync(live)).toBe(true);
	});
});

describe("purge", () => {
	test("manual purge refuses another owner's earlier tombstone before removing any worktree", async () => {
		const { ctx, addWorkspace, workspace, gitCalls } = setup();
		addWorkspace("old", {
			createdByUserId: "bob",
			archivedAt: 1,
			archiveReason: "merged",
		});
		await softDeleteProject(ctx, PROJECT_ID);
		await expect(purgeDeletedProject(ctx, PROJECT_ID)).rejects.toThrow(
			"Only the workspace owner",
		);
		expect(workspace("old")?.archiveReason).toBe("merged");
		expect(gitCalls).toEqual([]);
	});
	test("keeps projects inside the restore window", async () => {
		const { ctx, project } = setup();
		await softDeleteProject(ctx, PROJECT_ID);
		expect(await purgeExpiredProjects(ctx)).toBe(0);
		expect(project()).toBeDefined();
	});

	test("removes expired projects and their worktrees but never the repository", async () => {
		const { ctx, addWorkspace, repoPath, gitCalls, project, workspace } =
			setup();
		const live = addWorkspace("live");
		addWorkspace("checkout", { type: "local" });
		const { deletedAt } = (await softDeleteProject(ctx, PROJECT_ID)) as {
			deletedAt: number;
		};
		expect(
			await purgeExpiredProjects(
				ctx,
				deletedAt + PROJECT_RESTORE_WINDOW_MS + 1,
			),
		).toBe(1);
		expect(project()).toBeUndefined();
		expect(workspace("live")).toBeUndefined();
		expect(gitCalls).toEqual([["worktree", "remove", live, "force=false"]]);
		expect(existsSync(repoPath)).toBe(true);
	});
});

describe("delete permanently", () => {
	test("purges a deleted project right away", async () => {
		const { ctx, addWorkspace, gitCalls, project, repoPath, events } = setup();
		const live = addWorkspace("live");
		await softDeleteProject(ctx, PROJECT_ID);
		expect(await purgeDeletedProject(ctx, PROJECT_ID)).toBe(true);
		expect(events).toContainEqual({
			kind: "workspace",
			id: "live",
			type: "purged",
		});
		expect(project()).toBeUndefined();
		expect(gitCalls).toEqual([["worktree", "remove", live, "force=false"]]);
		expect(existsSync(repoPath)).toBe(true);
	});

	test("a rejected worktree removal does not skip the next clean worktree", async () => {
		const { ctx, addWorkspace, project, gitCalls } = setup();
		const refused = addWorkspace("refused");
		const clean = addWorkspace("clean");
		const remove = cleanupGitOps.removeWorktree;
		cleanupGitOps.removeWorktree = async (input) => {
			if (input.worktreePath === refused) throw new Error("symbolic link");
			return remove(input);
		};
		await softDeleteProject(ctx, PROJECT_ID);
		expect(await purgeDeletedProject(ctx, PROJECT_ID)).toBe(true);
		expect(project()).toBeUndefined();
		expect(existsSync(refused)).toBe(true);
		expect(existsSync(clean)).toBe(false);
		expect(gitCalls).toEqual([["worktree", "remove", clean, "force=false"]]);
	});

	test("refuses a project that was never deleted", async () => {
		const { ctx, addWorkspace, gitCalls, project } = setup();
		addWorkspace("live");
		expect(await purgeDeletedProject(ctx, PROJECT_ID)).toBe(false);
		expect(project()).toBeDefined();
		expect(gitCalls).toEqual([]);
	});
});

describe("deletion impact", () => {
	test("reports running terminals, agents and last activity per workspace", () => {
		const { db, ctx, addWorkspace } = setup();
		addWorkspace("busy", { createdByUserId: "bob", lastActivityAt: 100 });
		addWorkspace("idle", { createdByUserId: "alice", lastActivityAt: null });
		addWorkspace("old", { archivedAt: 5, archiveReason: "deleted" });
		db.insert(terminalSessions)
			.values([
				{ id: "t1", originWorkspaceId: "busy", lastAttachedAt: 300 },
				{ id: "t2", originWorkspaceId: "busy" },
				{ id: "t3", originWorkspaceId: "busy", disposeRequestedAt: 1 },
				{ id: "t4", originWorkspaceId: "busy", status: "exited" },
			])
			.run();
		db.insert(terminalAgentBindings)
			.values([
				{
					terminalId: "t1",
					workspaceId: "busy",
					agentId: "claude" as never,
					startedAt: 1,
					lastEventAt: 500,
					lastEventType: "tool",
				},
				{
					terminalId: "t2",
					workspaceId: "busy",
					agentId: "codex" as never,
					startedAt: 1,
					lastEventAt: 900,
					lastEventType: "stop",
					endedAt: 950,
				},
			])
			.run();
		expect(readDeletionImpact(ctx, PROJECT_ID)).toEqual([
			{
				workspaceId: "busy",
				name: "busy",
				createdByUserId: "bob",
				runningTerminalCount: 2,
				runningAgentCount: 1,
				lastActiveAt: 500,
			},
			{
				workspaceId: "idle",
				name: "idle",
				createdByUserId: "alice",
				runningTerminalCount: 0,
				runningAgentCount: 0,
				lastActiveAt: null,
			},
		]);
	});
});
