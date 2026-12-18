import { Database } from "bun:sqlite";
import { afterAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import {
	projects,
	pullRequests,
	tagFolderSettings,
	workspaces,
} from "../../../db/schema";
import { createUserSimpleGit } from "../../../runtime/git/simple-git";
import type { HostServiceContext } from "../../../types";
import { insertLocalWorkspace } from "../../../workspaces/local-workspace-store";
import { createCallerFactory } from "../../index";
import { workspaceCreationRouter } from "../workspace-creation/workspace-creation";
import { createFromImportLocal } from "./handlers";
import { projectRouter } from "./project";
import { createLocalWorkspace } from "./utils/create-local-workspace";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../../drizzle");

function createTestDb(): HostDb {
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
	sqlite.run("PRAGMA foreign_keys = ON");
	// bun:sqlite's drizzle type differs from the better-sqlite3-based HostDb,
	// but the query surface used here is identical (same cast as other tests).
	return db as unknown as HostDb;
}

const tempRepoDirs: string[] = [];
afterAll(() => {
	for (const dir of tempRepoDirs) {
		rmSync(dir, { recursive: true, force: true });
	}
});

/** Real git repo in a temp dir; returns the canonical git root (macOS
 * /var → /private/var symlinks resolved by rev-parse, which is exactly
 * what findByPath compares against). Dirs are removed in afterAll. */
async function createTempGitRepo(): Promise<string> {
	const dir = mkdtempSync(join(tmpdir(), "v1-import-test-"));
	tempRepoDirs.push(dir);
	const git = createUserSimpleGit(dir);
	try {
		await git.init(["--initial-branch=main"]);
	} catch {
		await git.init();
	}
	await git.addConfig("user.email", "test@test.local");
	await git.addConfig("user.name", "Test");
	await git.raw(["commit", "--allow-empty", "-m", "init"]);
	return (await git.revparse(["--show-toplevel"])).trim();
}

/** Detaches HEAD and returns the branch it was on, so a test can restore
 * the checkout without assuming git's default branch name. */
async function detachHead(root: string): Promise<string> {
	const git = createUserSimpleGit(root);
	const branch = (await git.raw(["symbolic-ref", "--short", "HEAD"])).trim();
	await git.raw(["checkout", "--detach"]);
	expect((await git.revparse(["--abbrev-ref", "HEAD"])).trim()).toBe("HEAD");
	return branch;
}

function createRecordingApiStub() {
	const calls: string[] = [];
	const api = {
		analytics: { captureEvent: { mutate: async () => {} } },
		v2Project: {
			findByGitHubRemote: {
				query: async () => {
					calls.push("v2Project.findByGitHubRemote");
					return { candidates: [] };
				},
			},
		},
	};
	return { api, calls };
}

function createTestContext(db: HostDb, api: unknown): HostServiceContext {
	// Absorbs any broadcast method emitProjectChanged / workspace stores call.
	const eventBus = new Proxy({}, { get: () => () => {} });
	return {
		db,
		api,
		eventBus,
		git: async (path: string) => createUserSimpleGit(path),
		isAuthenticated: true,
		organizationId: "org-test",
	} as unknown as HostServiceContext;
}

describe("findByPath walkAllRemotes (v1 importer)", () => {
	it("matches non-GitHub remotes without exposing credentials", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await createUserSimpleGit(root).addRemote(
			"origin",
			"https://user:secret@git.example.com/team/demo.git",
		);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Demo",
			repoPath: root,
		});
		const caller = createCallerFactory(projectRouter)(ctx);
		expect(await caller.repositoryIdentities()).toEqual([
			{ id: projectId, available: true, identity: "git.example.com/team/demo" },
		]);
		const found = await caller.findByPath({ repoPath: root });
		expect("repoIdentity" in found && found.repoIdentity).toBe(
			"git.example.com/team/demo",
		);
	});

	it("reports a missing checkout so a lookup is not mistaken for complete", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const projectId = randomUUID();
		const nonRepoId = randomUUID();
		const nonRepo = mkdtempSync(join(tmpdir(), "not-a-repo-"));
		tempRepoDirs.push(nonRepo);
		db.insert(projects)
			.values({
				id: projectId,
				name: "Missing",
				repoPath: "/path/that/does/not/exist",
			})
			.run();
		db.insert(projects)
			.values({ id: nonRepoId, name: "Not a repo", repoPath: nonRepo })
			.run();
		const caller = createCallerFactory(projectRouter)(
			createTestContext(db, api),
		);
		expect(await caller.repositoryIdentities()).toEqual([
			{ id: projectId, available: false, identity: null },
			{ id: nonRepoId, available: false, identity: null },
		]);
	});
	it("returns the repository URL when importing a new folder", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const root = await createTempGitRepo();
		await createUserSimpleGit(root).addRemote(
			"origin",
			"git@github.com:acme/demo.git",
		);
		const caller = createCallerFactory(projectRouter)(
			createTestContext(db, api),
		);
		const result = await caller.findByPath({ repoPath: root });
		expect("repoCloneUrl" in result && result.repoCloneUrl).toBe(
			"https://github.com/acme/demo",
		);
	});

	it("returns the local row as authoritative without consulting the cloud", async () => {
		const db = createTestDb();
		const { api, calls } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();

		// Local-first project: exists only in the host's local DB — the
		// cloud has never heard of it (this is the bug's exact setup).
		db.insert(projects)
			.values({
				id: randomUUID(),
				repoPath: root,
				name: "My Project",
				updatedAt: 1,
			})
			.run();

		const caller = createCallerFactory(projectRouter)(ctx);
		const result = await caller.findByPath({
			repoPath: root,
			walkAllRemotes: true,
		});

		expect(result.candidates).toHaveLength(1);
		expect(result.candidates[0]?.source).toBe("local-path");
		expect(result.candidates[0]?.name).toBe("My Project");
		expect(result.cloudErrors).toHaveLength(0);
		// The whole point: no staleness probe, no remote walk.
		expect(calls).toHaveLength(0);
	});

	it("still walks cloud remotes when no local row exists", async () => {
		const db = createTestDb();
		const { api, calls } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();

		const caller = createCallerFactory(projectRouter)(ctx);
		const result = await caller.findByPath({
			repoPath: root,
			walkAllRemotes: true,
			expectedRemoteUrl: "https://github.com/acme/demo",
		});

		expect(result.candidates).toHaveLength(0);
		expect(calls).toContain("v2Project.findByGitHubRemote");
	});
});

describe("createFromImportLocal idempotency", () => {
	it("sets up an existing project by cloning a non-GitHub repository", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		const parentDir = mkdtempSync(join(tmpdir(), "project-setup-test-"));
		tempRepoDirs.push(parentDir);
		const projectId = randomUUID();
		const caller = createCallerFactory(projectRouter)(ctx);
		await expect(
			caller.setup({
				projectId,
				origin: { name: "Existing", repoCloneUrl: root },
				mode: { kind: "clone", parentDir },
			}),
		).rejects.toThrow("Could not parse GitHub remote");
		const result = await caller.setup({
			projectId,
			origin: { name: "Existing", repoCloneUrl: root, allowAnyGitRemote: true },
			mode: { kind: "clone", parentDir },
		});
		expect(result.repoPath).toStartWith(parentDir);
		expect(
			db.select().from(projects).where(eq(projects.id, projectId)).get()?.name,
		).toBe("Existing");
	});

	it("verifies the remote when linking a non-GitHub folder", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await createUserSimpleGit(root).addRemote(
			"origin",
			"git@git.example.com:team/demo.git",
		);
		const caller = createCallerFactory(projectRouter)(ctx);
		const projectId = randomUUID();
		await expect(
			caller.setup({
				projectId,
				origin: { repoIdentity: "git.example.com/team/other" },
				mode: { kind: "import", repoPath: root },
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
		await caller.setup({
			projectId,
			origin: { repoIdentity: "git.example.com/team/demo" },
			mode: { kind: "import", repoPath: root },
		});
		expect(
			db.select().from(projects).where(eq(projects.id, projectId)).get()
				?.repoPath,
		).toBe(root);
	});
	it("moves workspaces and tag settings when linking a duplicate identity", async () => {
		const db = createTestDb();
		db.$client.exec("PRAGMA foreign_keys = ON");
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await createUserSimpleGit(root).addRemote(
			"origin",
			"git@github.com:acme/demo.git",
		);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Demo",
			repoPath: root,
		});
		const workspace = insertLocalWorkspace(ctx, {
			projectId,
			worktreePath: root,
			branch: "main",
			name: "main",
		});
		const pullRequestId = randomUUID();
		db.insert(pullRequests)
			.values({
				id: pullRequestId,
				projectId,
				repoProvider: "github",
				repoOwner: "acme",
				repoName: "demo",
				prNumber: 1,
				url: "https://github.com/acme/demo/pull/1",
				title: "Change",
				state: "open",
				headBranch: "main",
				headSha: "abc",
			})
			.run();
		db.update(workspaces)
			.set({ pullRequestId })
			.where(eq(workspaces.id, workspace.id))
			.run();
		db.insert(tagFolderSettings)
			.values({ scope: projectId, tag: "test", displayName: "Test" })
			.run();
		const targetId = randomUUID();
		const caller = createCallerFactory(projectRouter)(ctx);
		await caller.mergeIdentity({
			sourceId: projectId,
			targetId,
			repoIdentity: "github.com/acme/demo",
		});
		expect(
			db
				.select()
				.from(projects)
				.all()
				.map((row) => row.id),
		).toEqual([targetId]);
		expect(
			db.select().from(workspaces).where(eq(workspaces.id, workspace.id)).get()
				?.projectId,
		).toBe(targetId);
		expect(db.select().from(tagFolderSettings).all()[0]?.scope).toBe(targetId);
		expect(
			db
				.select()
				.from(pullRequests)
				.where(eq(pullRequests.id, pullRequestId))
				.get()?.projectId,
		).toBe(targetId);
		expect(
			db.select().from(workspaces).where(eq(workspaces.id, workspace.id)).get()
				?.pullRequestId,
		).toBe(pullRequestId);
		expect(
			await caller.mergeIdentity({
				sourceId: projectId,
				targetId,
				repoIdentity: "github.com/acme/demo",
			}),
		).toEqual({ merged: false });
	});

	it("keeps old identities through successive merges and rejects conflicting aliases", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await createUserSimpleGit(root).addRemote(
			"origin",
			"git@github.com:acme/demo.git",
		);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Demo",
			repoPath: root,
		});
		const oldId = randomUUID();
		const targetId = randomUUID();
		const finalId = randomUUID();
		const caller = createCallerFactory(projectRouter)(ctx);
		await caller.recordAliases({ projectId, oldIds: [oldId] });
		await caller.mergeIdentity({
			sourceId: projectId,
			targetId,
			repoIdentity: "github.com/acme/demo",
			oldIds: [oldId],
		});
		await caller.mergeIdentity({
			sourceId: targetId,
			targetId: finalId,
			repoIdentity: "github.com/acme/demo",
			oldIds: [oldId, projectId],
		});
		expect(await caller.listAliases()).toEqual(
			expect.arrayContaining([
				{ oldId, projectId: finalId },
				{ oldId: projectId, projectId: finalId },
				{ oldId: targetId, projectId: finalId },
			]),
		);
		await expect(
			caller.recordAliases({ projectId: finalId, oldIds: [finalId] }),
		).rejects.toThrow("still present");
	});

	it("does not merge projects already present on the same host", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await createUserSimpleGit(root).addRemote(
			"origin",
			"https://github.com/acme/demo.git",
		);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Demo",
			repoPath: root,
		});
		const targetId = randomUUID();
		db.insert(projects)
			.values({ id: targetId, name: "Other", repoPath: "/another/checkout" })
			.run();
		const caller = createCallerFactory(projectRouter)(ctx);
		await expect(
			caller.mergeIdentity({
				sourceId: projectId,
				targetId,
				repoIdentity: "github.com/acme/demo",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
		expect(db.select().from(projects).all()).toHaveLength(2);
	});

	it("merges a project using a non-GitHub remote", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await createUserSimpleGit(root).addRemote(
			"origin",
			"git@git.example.com:team/demo.git",
		);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Demo",
			repoPath: root,
		});
		const targetId = randomUUID();
		const caller = createCallerFactory(projectRouter)(ctx);
		await caller.mergeIdentity({
			sourceId: projectId,
			targetId,
			repoIdentity: "git.example.com/team/demo",
		});
		expect(
			db
				.select()
				.from(projects)
				.all()
				.map((project) => project.id),
		).toEqual([targetId]);
	});
	it("reuses the existing project for the same repo path and preserves identity", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();

		const first = await createFromImportLocal(ctx, {
			name: "Imported",
			repoPath: root,
		});
		expect(first.created).toBe(true);

		// User customizes the project in v2 — a re-import must not undo this.
		db.update(projects)
			.set({ name: "Custom Name", color: "#112233", icon: "none" })
			.where(eq(projects.id, first.projectId))
			.run();

		const second = await createFromImportLocal(ctx, {
			name: "Imported (again)",
			repoPath: root,
		});

		expect(second.projectId).toBe(first.projectId);
		expect(second.created).toBe(false);

		const rows = db.select().from(projects).all();
		expect(rows).toHaveLength(1);
		expect(rows[0]?.name).toBe("Custom Name");
		expect(rows[0]?.color).toBe("#112233");
		expect(rows[0]?.icon).toBe("none");
	});
});

// A v1 project whose checkout sits on a detached HEAD must still import;
// the v1→v2 auto-migration ledgers a throwing import as `error`, which
// blocks the flip gate for the whole machine. The branch requirement lives
// only on local-workspace creation, and the importer never reaches it for
// a detached main checkout (listProjectWorktrees drops it), so the v1 main
// workspace lands as a non-blocking skip instead.
describe("detached-HEAD repos (v1 importer)", () => {
	it("importLocal persists the project row without a main workspace", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await detachHead(root);

		const result = await createFromImportLocal(ctx, {
			name: "Detached",
			repoPath: root,
		});

		expect(result.created).toBe(true);
		expect(result.repoPath).toBe(root);
		const row = db
			.select()
			.from(projects)
			.where(eq(projects.id, result.projectId))
			.get();
		expect(row?.repoPath).toBe(root);
		expect(db.select().from(workspaces).all()).toHaveLength(0);
	});

	it("setup mode=import links the project without a main workspace", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		await detachHead(root);
		const projectId = randomUUID();

		const caller = createCallerFactory(projectRouter)(ctx);
		const result = await caller.setup({
			projectId,
			origin: { name: "Detached" },
			mode: { kind: "import", repoPath: root, allowRelocate: false },
		});

		expect(result.repoPath).toBe(root);
		const row = db
			.select()
			.from(projects)
			.where(eq(projects.id, projectId))
			.get();
		expect(row?.repoPath).toBe(root);
		expect(db.select().from(workspaces).all()).toHaveLength(0);
	});

	it("listProjectWorktrees omits the detached main checkout, so the importer skips its v1 workspace instead of creating a local one", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		const branch = await detachHead(root);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Detached",
			repoPath: root,
		});

		const caller = createCallerFactory(workspaceCreationRouter)(ctx);
		const detached = await caller.listProjectWorktrees({ projectId });
		expect(detached.worktrees.find((w) => w.isMainWorktree)).toBeUndefined();

		await createUserSimpleGit(root).raw(["checkout", branch]);
		const onBranch = await caller.listProjectWorktrees({ projectId });
		expect(onBranch.worktrees.find((w) => w.isMainWorktree)?.branch).toBe(
			branch,
		);
	});

	it("local workspace creation still requires a branch, and succeeds once one is checked out", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		const branch = await detachHead(root);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Detached",
			repoPath: root,
		});

		const attempt = createLocalWorkspace(ctx, {
			projectId,
			repoPath: root,
			name: "local",
		});
		await expect(attempt).rejects.toMatchObject({
			code: "PRECONDITION_FAILED",
			message: expect.stringContaining("detached-HEAD"),
		});
		expect(db.select().from(workspaces).all()).toHaveLength(0);

		await createUserSimpleGit(root).raw(["checkout", branch]);
		const created = await createLocalWorkspace(ctx, {
			projectId,
			repoPath: root,
			name: "local",
		});
		expect(created.projectId).toBe(projectId);
		expect(created.type).toBe("local");
		expect(created.branch).toBe(branch);
		expect(created.worktreePath).toBe(root);
	});
});

describe("listProjectWorktrees", () => {
	it("reports the id of the workspace that tracks each worktree", async () => {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const root = await createTempGitRepo();
		const worktreePath = join(root, "..", `${randomUUID()}-feature`);
		tempRepoDirs.push(worktreePath);
		await createUserSimpleGit(root).raw([
			"worktree",
			"add",
			"-b",
			"feature",
			worktreePath,
		]);
		const { projectId } = await createFromImportLocal(ctx, {
			name: "Worktrees",
			repoPath: root,
		});
		const caller = createCallerFactory(workspaceCreationRouter)(ctx);
		const feature = async () =>
			(await caller.listProjectWorktrees({ projectId })).worktrees.find(
				(w) => w.branch === "feature",
			);

		expect(await feature()).toMatchObject({
			hasWorkspace: false,
			workspaceId: null,
		});

		const row = insertLocalWorkspace(ctx, {
			projectId,
			worktreePath,
			branch: "feature",
			name: "feature",
		});
		expect(await feature()).toMatchObject({
			hasWorkspace: true,
			workspaceId: row.id,
		});
	});
});

describe("a deleted project on the same repo", () => {
	async function setUpThenDelete() {
		const db = createTestDb();
		const { api } = createRecordingApiStub();
		const ctx = createTestContext(db, api);
		const caller = createCallerFactory(projectRouter)(ctx);
		const root = await createTempGitRepo();
		const deleted = await createFromImportLocal(ctx, {
			name: "Deleted",
			repoPath: root,
		});
		await caller.remove({ projectId: deleted.projectId });
		const projectId = randomUUID();
		await caller.setup({
			projectId,
			origin: { name: "From other machine" },
			mode: { kind: "import", repoPath: root },
		});
		return { db, ctx, caller, root, deletedId: deleted.projectId, projectId };
	}

	it("does not block setting up the repo as another project", async () => {
		const { db, deletedId, projectId, root } = await setUpThenDelete();

		const live = db.select().from(projects).where(eq(projects.id, projectId));
		expect(live.get()?.repoPath).toBe(root);
		expect(live.get()?.deletedAt).toBeNull();
		const old = db.select().from(projects).where(eq(projects.id, deletedId));
		expect(old.get()?.deletedAt).not.toBeNull();
	});

	it("refuses to restore the deleted project while the repo belongs to another", async () => {
		const { caller, deletedId } = await setUpThenDelete();

		await expect(caller.restore({ projectId: deletedId })).rejects.toThrow(
			"Repository is already set up as another project on this device.",
		);
	});

	it("re-importing the folder returns the live project, not the deleted one", async () => {
		const { ctx, root, projectId } = await setUpThenDelete();

		const again = await createFromImportLocal(ctx, {
			name: "Again",
			repoPath: root,
		});
		expect(again.projectId).toBe(projectId);
	});
});
