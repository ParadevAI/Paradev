import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import {
	chmodSync,
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workspaces } from "../src/db/schema";
import { workspaceRouter } from "../src/trpc/router/workspace";
import { cleanupGitOps } from "../src/trpc/router/workspace-cleanup/git-ops";
import { isLocalCheckoutWorkspace } from "../src/trpc/router/workspace-cleanup/is-local-checkout-workspace";
import {
	__testDestroysInFlight,
	cleanupQueueLimits,
	cleanupTeardownOps,
	destroyWorkspace,
	workspaceCleanupRouter,
} from "../src/trpc/router/workspace-cleanup/workspace-cleanup";
import { isWorktreeBeingDeleted } from "../src/trpc/router/workspace-cleanup/worktrees-being-deleted";
import type { HostServiceContext } from "../src/types";
import { WorkerTaskError } from "../src/workers/WorkerTaskRunner";

type WorkspaceRow = {
	id: string;
	projectId: string | null;
	worktreePath: string;
	branch: string;
	type?: "local" | "worktree" | "session";
	pullRequestId?: string | null;
	archivedAt?: number | null;
	archiveReason?: "user" | "merged" | "deleted" | null;
	teardownRanAt?: number | null;
};
type ProjectRow = {
	id: string;
	repoPath: string;
	worktreeBaseDir?: string;
	name?: string;
};

type WorktreeState = { hasChanges: boolean; hasUnpushedCommits: boolean };

interface ContextSpec {
	workspace?: WorkspaceRow;
	project?: ProjectRow;
	// git-ops behavior for this test; the ops are patched below so the
	// saga's git work never spawns anything. Task-internal behaviors
	// (rev-list swallow, `--force --force` semantics, registry verification)
	// are covered by the real handlers in the integration suite.
	worktreeState?: WorktreeState | (() => Promise<WorktreeState>);
	// Simulates ctx.git()/env-resolution failure ("failed to open repo").
	resolveGitEnvThrows?: boolean;
	removeWorktree?: (input: { force?: boolean }) => Promise<{
		stillRegistered: boolean;
		removeError?: string;
	}>;
	deleteBranch?: () => Promise<{ deleted: boolean }>;
	saveUncommittedChanges?: (input: {
		ref: string;
	}) => Promise<{ commit: string } | null>;
	// Simulates sqlite failure at the archive UPDATE — the commit point.
	dbUpdateThrows?: boolean | "once";
	// A live workspace that adopted the worktree while the delete was queued.
	liveWorktreeOwner?: { id: string; worktreePath: string };
}

// Mutable per-test behavior read by the patched ops; makeCtx resets it.
// The methods are patched in place (NOT via mock.module — bun leaks module
// mocks across test files in the same process, which would poison the
// integration suite's real git-ops) and restored in afterAll.
let gitOpsSpec: ContextSpec = {};

const realGitOps = { ...cleanupGitOps };
const realTeardownOps = { ...cleanupTeardownOps };
afterAll(() => {
	Object.assign(cleanupGitOps, realGitOps);
	Object.assign(cleanupTeardownOps, realTeardownOps);
});

Object.assign(cleanupGitOps, {
	resolveGitEnv: async () => {
		if (gitOpsSpec.resolveGitEnvThrows) throw new Error("git env boom");
		return {};
	},
	readWorktreeState: async () => {
		const state = gitOpsSpec.worktreeState;
		if (typeof state === "function") return state();
		return state ?? { hasChanges: false, hasUnpushedCommits: false };
	},
	removeWorktree: async (input) => ({
		branchHead: input.expectedBranch ? "test-head" : undefined,
		...((await gitOpsSpec.removeWorktree?.(input)) ?? {
			stillRegistered: false,
		}),
	}),
	saveUncommittedChanges: async (input) =>
		gitOpsSpec.saveUncommittedChanges
			? gitOpsSpec.saveUncommittedChanges(input)
			: null,
	deleteLocalBranch: async () =>
		gitOpsSpec.deleteBranch ? gitOpsSpec.deleteBranch() : { deleted: true },
} satisfies typeof realGitOps);

/** Test teardown only: a directory whose write bit is cleared defeats
 * `rmSync` exactly as it defeats the code under test, so the fixtures below
 * hand their permissions back before deleting themselves. */
function restoreOwnerAccess(root: string): void {
	chmodSync(root, 0o700);
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		if (entry.isDirectory()) restoreOwnerAccess(join(root, entry.name));
	}
}

function makeCtx(spec: ContextSpec): HostServiceContext & {
	__mocks: {
		broadcastWorkspaceDeletionCommitted: ReturnType<typeof mock>;
		broadcastWorkspaceChanged: ReturnType<typeof mock>;
	};
} {
	gitOpsSpec = spec;
	const workspaceRow = spec.workspace
		? { type: "worktree", createdByUserId: "owner", ...spec.workspace }
		: undefined;
	const workspaceFindFirst = mock(() => ({
		sync: () => workspaceRow,
	}));
	const projectFindFirst = mock(() => ({
		// `projects.name` is NOT NULL DEFAULT '' in the real table.
		sync: () => (spec.project ? { name: "", ...spec.project } : undefined),
	}));

	const dbDeleteRun = mock(() => {});
	const dbDeleteWhere = mock(() => ({ run: dbDeleteRun }));
	const dbInsertRun = mock(() => {});
	let updateThrown = false;
	const dbUpdateRun = mock(() => {
		if (!spec.dbUpdateThrows) return;
		if (spec.dbUpdateThrows === "once" && updateThrown) return;
		updateThrown = true;
		throw new Error("sqlite update boom");
	});
	const terminalSelectAll = mock(() => []);
	const broadcastWorkspaceDeletionCommitted = mock(() => {});
	const broadcastWorkspaceChanged = mock(() => {});

	const ctx = {
		isAuthenticated: true,
		userId: "owner",
		organizationId: "org-1",
		git: (async () => {
			throw new Error("unexpected ctx.git call — cleanup goes through git-ops");
		}) as never,
		github: (async () => ({})) as never,
		api: undefined,
		db: {
			query: {
				workspaces: { findFirst: workspaceFindFirst },
				projects: { findFirst: projectFindFirst },
				pullRequests: { findFirst: () => ({ sync: () => undefined }) },
			},
			select: () => ({
				from: (table: unknown) => ({
					where: () => ({
						all:
							table === workspaces && spec.liveWorktreeOwner
								? () => [spec.liveWorktreeOwner]
								: terminalSelectAll,
						get: () => undefined,
					}),
				}),
			}),
			update: () => ({
				set: () => ({ where: () => ({ run: dbUpdateRun }) }),
			}),
			delete: () => ({ where: dbDeleteWhere }),
			insert: () => ({
				values: () => ({
					onConflictDoNothing: () => ({ run: dbInsertRun }),
					run: dbInsertRun,
				}),
			}),
		} as never,
		runtime: {} as never,
		eventBus: {
			broadcastWorkspaceChanged,
			broadcastWorkspaceDeletionCommitted,
		} as never,
	};
	return Object.assign(ctx as HostServiceContext, {
		__mocks: { broadcastWorkspaceChanged, broadcastWorkspaceDeletionCommitted },
	});
}

describe("isLocalCheckoutWorkspace", () => {
	test("does not share the checkout when no local workspace row", async () => {
		const ctx = makeCtx({});
		const result = await isLocalCheckoutWorkspace(ctx, "ws-1");
		expect(result.sharesProjectCheckout).toBe(false);
		expect(result.local).toBeUndefined();
	});

	test("shares the checkout when worktreePath equals project repoPath", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "is-local-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "main",
				},
				project: { id: "p-1", repoPath: tmp },
			});
			const result = await isLocalCheckoutWorkspace(ctx, "ws-1");
			expect(result.sharesProjectCheckout).toBe(true);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
		}
	});

	test("normalizes paths via realpath (symlinked worktree path equals repoPath)", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "is-local-"));
		const realRepo = join(tmp, "real-repo");
		const symRepo = join(tmp, "sym-repo");
		mkdirSync(realRepo);
		writeFileSync(join(realRepo, ".keep"), "");
		symlinkSync(realRepo, symRepo);
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: symRepo,
					branch: "main",
				},
				project: { id: "p-1", repoPath: realRepo },
			});
			const result = await isLocalCheckoutWorkspace(ctx, "ws-1");
			expect(result.sharesProjectCheckout).toBe(true);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
		}
	});

	test("shares the checkout via local type even when paths differ", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/some/branch/wt",
				branch: "feature",
				type: "local",
			},
			project: { id: "p-1", repoPath: "/some/repo" },
		});
		const result = await isLocalCheckoutWorkspace(ctx, "ws-1");
		expect(result.sharesProjectCheckout).toBe(true);
	});

	test("does not share the checkout when neither path equality nor local type fires", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/branch/wt",
				branch: "feature",
				type: "worktree",
			},
			project: { id: "p-1", repoPath: "/repo" },
		});
		const result = await isLocalCheckoutWorkspace(ctx, "ws-1");
		expect(result.sharesProjectCheckout).toBe(false);
	});
});

describe("workspaceCleanup.inspect", () => {
	const wsAndProject = {
		workspace: {
			id: "ws-1",
			projectId: "p-1",
			worktreePath: "/branch/wt",
			branch: "feature",
		},
		project: { id: "p-1", repoPath: "/repo" },
	};

	test("a local workspace is deletable without reading the shared checkout's state", async () => {
		const ctx = makeCtx({
			...wsAndProject,
			workspace: { ...wsAndProject.workspace, type: "local" },
			worktreeState: async () => {
				throw new Error("must not read the checkout");
			},
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.inspect({ workspaceId: "ws-1" });
		expect(result).toEqual({
			canDelete: true,
			reason: null,
			hasChanges: false,
			hasUnpushedCommits: false,
			sharesProjectCheckout: true,
		});
	});

	test("returns canDelete: true with no warnings when no local row", async () => {
		const ctx = makeCtx({});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.inspect({ workspaceId: "ws-1" });
		expect(result).toEqual({
			canDelete: true,
			reason: null,
			hasChanges: false,
			hasUnpushedCommits: false,
			sharesProjectCheckout: false,
		});
	});

	test("flags hasChanges from the worktree-state task", async () => {
		const ctx = makeCtx({
			...wsAndProject,
			worktreeState: { hasChanges: true, hasUnpushedCommits: false },
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.inspect({ workspaceId: "ws-1" });
		expect(result.hasChanges).toBe(true);
		expect(result.hasUnpushedCommits).toBe(false);
	});

	test("flags hasUnpushedCommits from the worktree-state task", async () => {
		const ctx = makeCtx({
			...wsAndProject,
			worktreeState: { hasChanges: false, hasUnpushedCommits: true },
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.inspect({ workspaceId: "ws-1" });
		expect(result.hasChanges).toBe(false);
		expect(result.hasUnpushedCommits).toBe(true);
	});

	test("swallows worktree-state task failures and returns canDelete: true", async () => {
		const ctx = makeCtx({
			...wsAndProject,
			worktreeState: () => Promise.reject(new Error("status boom")),
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.inspect({ workspaceId: "ws-1" });
		expect(result).toEqual({
			canDelete: true,
			reason: null,
			hasChanges: false,
			hasUnpushedCommits: false,
			sharesProjectCheckout: false,
		});
	});

	test("swallows git env-resolution failures and returns canDelete: true with no warnings", async () => {
		const ctx = makeCtx({
			...wsAndProject,
			resolveGitEnvThrows: true,
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.inspect({ workspaceId: "ws-1" });
		expect(result).toEqual({
			canDelete: true,
			reason: null,
			hasChanges: false,
			hasUnpushedCommits: false,
			sharesProjectCheckout: false,
		});
	});
});

describe("workspaceCleanup.destroy in-flight guard", () => {
	beforeEach(() => __testDestroysInFlight.clear());

	test("clears the Set on success", async () => {
		const ctx = makeCtx({});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		await caller.destroy({
			workspaceId: "ws-1",
			deleteBranch: false,
			force: false,
		});
		expect(__testDestroysInFlight.has("ws-1")).toBe(false);
	});

	test("rejects a concurrent call with CONFLICT + DELETE_IN_PROGRESS cause", async () => {
		__testDestroysInFlight.add("ws-1");
		const caller = workspaceCleanupRouter.createCaller(makeCtx({}));
		await expect(
			caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: false,
			}),
		).rejects.toMatchObject({
			code: "CONFLICT",
			cause: { kind: "DELETE_IN_PROGRESS" },
		});
	});

	test("retry after a failed destroy succeeds (no in-flight leak)", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/missing/wt",
				branch: "feature",
			},
			project: { id: "p-1", repoPath: "/repo" },
			dbUpdateThrows: "once",
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);

		await expect(
			caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			}),
		).rejects.toThrow();
		expect(__testDestroysInFlight.has("ws-1")).toBe(false);

		// Second attempt must NOT see DELETE_IN_PROGRESS — the Set was cleaned.
		const result = await caller.destroy({
			workspaceId: "ws-1",
			deleteBranch: false,
			force: true,
		});
		expect(result.success).toBe(true);
		expect(__testDestroysInFlight.has("ws-1")).toBe(false);
	});
});

describe("workspaceCleanup.destroy cleanup ordering", () => {
	beforeEach(() => __testDestroysInFlight.clear());

	test("a local workspace retires its record without touching git or disk", async () => {
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		writeFileSync(join(repo, "dirty.txt"), "uncommitted");
		let gitTouched = false;
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: repo,
					branch: "main",
					type: "local",
				},
				project: { id: "p-1", repoPath: repo },
				worktreeState: async () => {
					gitTouched = true;
					return { hasChanges: true, hasUnpushedCommits: true };
				},
				removeWorktree: async () => {
					gitTouched = true;
					return { stillRegistered: false };
				},
				deleteBranch: async () => {
					gitTouched = true;
					return { deleted: true };
				},
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: true,
				force: false,
			});

			expect(result.success).toBe(true);
			expect(result.worktreeRemoved).toBe(false);
			expect(result.branchDeleted).toBe(false);
			expect(gitTouched).toBe(false);
			expect(existsSync(join(repo, "dirty.txt"))).toBe(true);
			const events = ctx.__mocks.broadcastWorkspaceChanged.mock.calls.map(
				(call) => (call[0] as { eventType: string }).eventType,
			);
			expect(events).toEqual(["deleted"]);
			expect(
				ctx.__mocks.broadcastWorkspaceDeletionCommitted,
			).toHaveBeenCalledWith("ws-1");
		} finally {
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("worktree removal failure blocks local delete while the path still exists", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		// The repo must exist on disk: a missing repo directory now takes the
		// direct-removal branch instead of the mocked git layer under test.
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				// git still lists the worktree after the remove attempt — the
				// authoritative signal that cleanup did not succeed.
				removeWorktree: async () => ({ stillRegistered: true }),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			await expect(
				caller.destroy({
					workspaceId: "ws-1",
					deleteBranch: false,
					force: true,
				}),
			).rejects.toThrow(/Failed to remove worktree/i);
			// Mark-first: the row archives at the commit point, then the
			// failure un-archives it — a deleted/created broadcast pair.
			const events = ctx.__mocks.broadcastWorkspaceChanged.mock.calls.map(
				(call) => (call[0] as { eventType: string }).eventType,
			);
			expect(events).toEqual(["deleted", "created"]);
			expect(
				ctx.__mocks.broadcastWorkspaceDeletionCommitted,
			).not.toHaveBeenCalled();
		} finally {
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("git unregisters the worktree but the folder survives: destroy removes it", async () => {
		// git's `worktree remove --force --force` is not atomic: it can drop
		// the registration and then fail partway through its recursive delete
		// (locked file, live writer). The registry read then says "removed"
		// while the directory is still on disk (#6730).
		const base = mkdtempSync(join(tmpdir(), "worktrees-base-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		const worktree = join(base, "p-1", "wt-partial");
		mkdirSync(worktree, { recursive: true });
		writeFileSync(join(worktree, "leftover.txt"), "still here");
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: worktree,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo, worktreeBaseDir: base },
				removeWorktree: async () => ({
					stillRegistered: false,
					removeError:
						"error: failed to delete 'wt-partial': Operation not permitted",
				}),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});
			expect(result.success).toBe(true);
			expect(result.worktreeRemoved).toBe(true);
			expect(existsSync(worktree)).toBe(false);
		} finally {
			rmSync(base, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("git unregisters the worktree and a read-only directory blocks the delete: destroy restores write permission and removes it", async () => {
		// Removing an entry is a write to the directory that holds it, so a
		// single directory inside the worktree with its owner write bit
		// cleared makes its whole subtree undeletable — by git's recursive
		// delete and by the fallback rm alike, on every retry
		// (HOST-SERVICE-5J). Both shapes below were seen in the wild: a
		// tool's own output folder, and a Go module cache, which `go mod
		// download` leaves read-only by design.
		const base = mkdtempSync(join(tmpdir(), "worktrees-base-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		const worktree = join(base, "p-1", "wt-readonly");
		const results = join(worktree, "evals", "results");
		const goModule = join(worktree, "pkg", "mod", "gopkg.in", "yaml.v3");
		mkdirSync(results, { recursive: true });
		mkdirSync(goModule, { recursive: true });
		writeFileSync(join(results, "run.json"), "{}");
		writeFileSync(join(goModule, "README.md"), "read-only");
		chmodSync(join(goModule, "README.md"), 0o444);
		chmodSync(goModule, 0o555);
		chmodSync(join(worktree, "evals"), 0o555);
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: worktree,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo, worktreeBaseDir: base },
				removeWorktree: async () => ({
					stillRegistered: false,
					removeError:
						"error: failed to delete 'wt-readonly': Permission denied",
				}),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});
			expect(result.success).toBe(true);
			expect(result.worktreeRemoved).toBe(true);
			expect(existsSync(worktree)).toBe(false);
		} finally {
			restoreOwnerAccess(base);
			rmSync(base, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("a permission denial above the worktree is not repaired: destroy reports it and leaves the folder", async () => {
		// The recovery pass descends the worktree it was handed and stops
		// there. A managed-root directory *containing* the worktree that
		// denies writes is not ours to widen, so this stays exactly the
		// failure it is today — reported, folder on disk, row retryable.
		const base = mkdtempSync(join(tmpdir(), "worktrees-base-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		const projectRoot = join(base, "p-1");
		const worktree = join(projectRoot, "wt-parent-readonly");
		mkdirSync(worktree, { recursive: true });
		writeFileSync(join(worktree, "tracked.txt"), "x");
		chmodSync(projectRoot, 0o555);
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: worktree,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo, worktreeBaseDir: base },
				removeWorktree: async () => ({ stillRegistered: false }),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			await expect(
				caller.destroy({
					workspaceId: "ws-1",
					deleteBranch: false,
					force: true,
				}),
			).rejects.toThrow(/could not be removed/i);
			expect(existsSync(worktree)).toBe(true);
			// The pass never climbed out of the worktree to get its way.
			expect(statSync(projectRoot).mode & 0o777).toBe(0o555);
		} finally {
			restoreOwnerAccess(base);
			rmSync(base, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("git unregisters the worktree and leaves a dangling symlink: destroy removes the link", async () => {
		// A dangling link is not an absence: a stat-based recheck follows the
		// link, sees nothing, and reports the worktree removed while the entry
		// is still in the managed root.
		const base = mkdtempSync(join(tmpdir(), "worktrees-base-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		const worktree = join(base, "p-1", "wt-dangling");
		mkdirSync(join(base, "p-1"), { recursive: true });
		symlinkSync(join(base, "gone-target"), worktree);
		try {
			expect(existsSync(worktree)).toBe(false);
			expect(lstatSync(worktree, { throwIfNoEntry: false })).toBeDefined();
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: worktree,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo, worktreeBaseDir: base },
				removeWorktree: async () => ({ stillRegistered: false }),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});
			expect(result.success).toBe(true);
			expect(result.worktreeRemoved).toBe(true);
			expect(lstatSync(worktree, { throwIfNoEntry: false })).toBeUndefined();
		} finally {
			rmSync(base, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("worktree path is a symlink into the managed root: destroy removes the link, not through it", async () => {
		const base = mkdtempSync(join(tmpdir(), "worktrees-base-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		const outside = mkdtempSync(join(tmpdir(), "workspace-delete-outside-"));
		const worktree = join(base, "p-1", "wt-link");
		mkdirSync(join(base, "p-1"), { recursive: true });
		writeFileSync(join(outside, "user-data.txt"), "keep me");
		symlinkSync(outside, worktree);
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: worktree,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo, worktreeBaseDir: base },
				removeWorktree: async () => ({ stillRegistered: false }),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});
			expect(result.success).toBe(true);
			// The link resolves outside the managed root, so the root guard
			// refuses it and the target's contents are untouched.
			expect(result.worktreeRemoved).toBe(false);
			expect(existsSync(join(outside, "user-data.txt"))).toBe(true);
			expect(
				result.warnings.some((warning) => warning.includes("left on disk")),
			).toBe(true);
		} finally {
			rmSync(base, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
			rmSync(outside, { recursive: true, force: true });
		}
	});

	test("unregistered leftover outside the managed root is left on disk with a warning", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				// No worktreeBaseDir: the default root is under the home dir,
				// so this tmp path falls outside it and must not be rm'd.
				project: { id: "p-1", repoPath: repo },
				removeWorktree: async () => ({ stillRegistered: false }),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});
			expect(result.success).toBe(true);
			expect(existsSync(tmp)).toBe(true);
			// The folder is still on disk, so the result must not claim the
			// worktree was removed (#6785 review).
			expect(result.worktreeRemoved).toBe(false);
			expect(
				result.warnings.some((warning) => warning.includes("left on disk")),
			).toBe(true);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("still-registered failure surfaces git's own error", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				removeWorktree: async () => ({
					stillRegistered: true,
					removeError: "Operation not permitted",
				}),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			await expect(
				caller.destroy({
					workspaceId: "ws-1",
					deleteBranch: false,
					force: true,
				}),
			).rejects.toThrow(/Operation not permitted/);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("worktree removal task failure blocks local delete (post-remove state unknown)", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		// The repo must exist on disk: a missing repo directory now takes the
		// direct-removal branch instead of the mocked git layer under test.
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				removeWorktree: async () => {
					throw new Error("worktree list boom");
				},
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			await expect(
				caller.destroy({
					workspaceId: "ws-1",
					deleteBranch: false,
					force: true,
				}),
			).rejects.toThrow(/Failed to verify worktree removal/i);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("git env-resolution failure blocks local delete while the worktree path still exists", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		// The repo must exist on disk: a missing repo directory now takes the
		// direct-removal branch instead of the mocked git layer under test.
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				resolveGitEnvThrows: true,
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			await expect(
				caller.destroy({
					workspaceId: "ws-1",
					deleteBranch: false,
					force: true,
				}),
			).rejects.toThrow(/Failed to open project repo/i);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("missing project metadata warns but still deletes local state", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "missing-project",
					worktreePath: tmp,
					branch: "feature",
				},
				project: undefined,
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});

			expect(result.success).toBe(true);
			expect(result.worktreeRemoved).toBe(false);
			expect(result.warnings).toContain(
				`Skipped worktree removal at ${tmp}: project metadata is missing`,
			);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
		}
	});

	test("destroy archives the row and broadcasts once", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		// The repo must exist on disk: a missing repo directory now takes the
		// direct-removal branch instead of the mocked git layer under test.
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});
			expect(result.success).toBe(true);
			expect(ctx.__mocks.broadcastWorkspaceChanged).toHaveBeenCalledTimes(1);
		} finally {
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("a retention delete skips a workspace archived again after selection", async () => {
		const removeWorktree = mock(async () => ({ stillRegistered: false }));
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/wt/feature",
				branch: "feature",
				archivedAt: 2_000,
				archiveReason: "user",
			},
			project: { id: "p-1", repoPath: "/repo" },
			removeWorktree,
		});

		await expect(
			destroyWorkspace(ctx, {
				workspaceId: "ws-1",
				deleteBranch: false,
				force: false,
				teardownMode: "best-effort",
				expectedArchivedAt: 1_000,
				keepUnsavedWork: true,
			}),
		).rejects.toThrow(/changed after it was selected/);
		expect(removeWorktree).not.toHaveBeenCalled();
		expect(ctx.__mocks.broadcastWorkspaceChanged).not.toHaveBeenCalled();
	});

	function retentionDeleteFixture(spec: Partial<ContextSpec>) {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: tmp,
				branch: "feature",
				archivedAt: 1_000,
				archiveReason: "user",
			},
			project: { id: "p-1", repoPath: repo },
			worktreeState: { hasChanges: true, hasUnpushedCommits: true },
			...spec,
		});
		return {
			destroy: () =>
				destroyWorkspace(ctx, {
					workspaceId: "ws-1",
					deleteBranch: false,
					force: false,
					teardownMode: "skip",
					expectedArchivedAt: 1_000,
					keepUnsavedWork: true,
				}),
			dispose: () => {
				rmSync(tmp, { recursive: true, force: true });
				rmSync(repo, { recursive: true, force: true });
			},
		};
	}

	test("a retention delete saves uncommitted changes, then removes the worktree", async () => {
		const calls: string[] = [];
		const removeWorktree = mock(async (_input: { force?: boolean }) => {
			calls.push("remove");
			return { stillRegistered: false };
		});
		const fixture = retentionDeleteFixture({
			removeWorktree,
			saveUncommittedChanges: async ({ ref }) => {
				calls.push(`save ${ref}`);
				return { commit: "abc" };
			},
		});
		try {
			await fixture.destroy();
			expect(calls).toEqual(["save refs/paradev/archived/ws-1", "remove"]);
			expect(removeWorktree.mock.calls[0]?.[0].force).not.toBe(false);
		} finally {
			fixture.dispose();
		}
	});

	test("a retention delete keeps the worktree when its changes cannot be saved", async () => {
		const removeWorktree = mock(async () => ({ stillRegistered: false }));
		const fixture = retentionDeleteFixture({
			removeWorktree,
			saveUncommittedChanges: async () => {
				throw new Error("disk full");
			},
		});
		try {
			await expect(fixture.destroy()).rejects.toThrow(
				/could not save its uncommitted changes: disk full/,
			);
			expect(removeWorktree).not.toHaveBeenCalled();
		} finally {
			fixture.dispose();
		}
	});

	test("a worktree adopted by a live workspace while queued is left alone", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		const teardown = mock(async () => ({ status: "ok" as const }));
		const removeWorktree = mock(async () => ({ stillRegistered: false }));
		const deleteBranch = mock(async () => ({ deleted: true }));
		cleanupTeardownOps.runTeardown = teardown;
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				removeWorktree,
				deleteBranch,
				liveWorktreeOwner: { id: "ws-2", worktreePath: tmp },
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: true,
				force: true,
			});

			expect(result.success).toBe(true);
			expect(result.worktreeRemoved).toBe(false);
			expect(teardown).not.toHaveBeenCalled();
			expect(removeWorktree).not.toHaveBeenCalled();
			expect(deleteBranch).not.toHaveBeenCalled();
			expect(existsSync(tmp)).toBe(true);
		} finally {
			Object.assign(cleanupTeardownOps, realTeardownOps);
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("a delete that runs out of time before files go is cancelled and the workspace comes back", async () => {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		let teardownSignal: AbortSignal | undefined;
		cleanupTeardownOps.runTeardown = mock(
			async ({ abortSignal }: { abortSignal?: AbortSignal }) => {
				teardownSignal = abortSignal;
				return new Promise<never>(() => {});
			},
		) as never;
		const removeWorktree = mock(async () => ({ stillRegistered: false }));
		const realLimit = cleanupQueueLimits.slotTimeoutMs;
		cleanupQueueLimits.slotTimeoutMs = 20;
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: tmp,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				removeWorktree,
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const destroying = caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			});
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(isWorktreeBeingDeleted(tmp)).toBe(true);
			await expect(destroying).rejects.toThrow("took too long");
			expect(isWorktreeBeingDeleted(tmp)).toBe(false);

			expect(teardownSignal?.aborted).toBe(true);
			expect(removeWorktree).not.toHaveBeenCalled();
			expect(existsSync(tmp)).toBe(true);
			const eventTypes = ctx.__mocks.broadcastWorkspaceChanged.mock.calls.map(
				(call) => (call as unknown as [{ eventType: string }])[0].eventType,
			);
			expect(eventTypes.at(-1)).toBe("created");
		} finally {
			cleanupQueueLimits.slotTimeoutMs = realLimit;
			Object.assign(cleanupTeardownOps, realTeardownOps);
			rmSync(tmp, { recursive: true, force: true });
			rmSync(repo, { recursive: true, force: true });
		}
	});

	function setUpRemovalTimeout(removalMs: number | "never") {
		const tmp = mkdtempSync(join(tmpdir(), "workspace-delete-"));
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		cleanupTeardownOps.runTeardown = mock(async () => ({
			status: "ok" as const,
		}));
		let finishRemoval = () => {};
		const removal = new Promise<{ stillRegistered: boolean }>((resolve) => {
			finishRemoval = () => resolve({ stillRegistered: false });
			if (removalMs !== "never") setTimeout(finishRemoval, removalMs);
		});
		const deleteBranch = mock(async () => ({ deleted: true }));
		const realLimits = { ...cleanupQueueLimits };
		cleanupQueueLimits.slotTimeoutMs = 20;
		cleanupQueueLimits.reclaimGraceMs = 100;
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: tmp,
				branch: "feature",
			},
			project: { id: "p-1", repoPath: repo },
			removeWorktree: () => removal,
			deleteBranch,
		});
		return {
			caller: workspaceCleanupRouter.createCaller(ctx),
			ctx,
			deleteBranch,
			finishRemoval,
			cleanUp: () => {
				Object.assign(cleanupQueueLimits, realLimits);
				Object.assign(cleanupTeardownOps, realTeardownOps);
				rmSync(tmp, { recursive: true, force: true });
				rmSync(repo, { recursive: true, force: true });
			},
		};
	}

	test("a delete that runs out of time while removing files lets the removal finish", async () => {
		const setup = setUpRemovalTimeout(50);
		try {
			const result = await setup.caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: true,
				force: true,
			});

			expect(result.success).toBe(true);
			expect(result.warnings.join(" ")).not.toContain("taking too long");
			expect(setup.deleteBranch).toHaveBeenCalledTimes(1);
			expect(setup.ctx.__mocks.broadcastWorkspaceChanged).toHaveBeenCalledTimes(
				1,
			);
		} finally {
			setup.cleanUp();
		}
	});

	test("a removal that outlasts the grace stays deleted and keeps the workspace claimed until it ends", async () => {
		const setup = setUpRemovalTimeout("never");
		try {
			const result = await setup.caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: true,
				force: true,
			});

			expect(result.success).toBe(true);
			expect(result.warnings.join(" ")).toContain("taking too long");
			expect(setup.ctx.__mocks.broadcastWorkspaceChanged).toHaveBeenCalledTimes(
				1,
			);
			expect(__testDestroysInFlight.has("ws-1")).toBe(true);

			setup.finishRemoval();
			while (__testDestroysInFlight.has("ws-1")) {
				await new Promise((resolve) => setImmediate(resolve));
			}
		} finally {
			setup.cleanUp();
		}
	});

	test("branch delete failure is reported as a warning after the local commit point", async () => {
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: "/missing/wt",
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				deleteBranch: async () => {
					throw new Error("branch delete boom");
				},
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const result = await caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: true,
				force: true,
			});
			expect(result.success).toBe(true);
			expect(result.worktreeRemoved).toBe(true);
			expect(result.branchDeleted).toBe(false);
			expect(result.warnings).toContain(
				"Failed to delete branch feature: branch delete boom",
			);
		} finally {
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("worktree and project repo both gone: destroy succeeds without running git", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/gone/wt",
				branch: "feature",
			},
			project: { id: "p-1", repoPath: "/gone/repo" },
			removeWorktree: () =>
				Promise.reject(
					new Error("Cannot use simple-git on a directory that does not exist"),
				),
			deleteBranch: async () => {
				throw new Error("branch delete must not run");
			},
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);

		const result = await caller.destroy({
			workspaceId: "ws-1",
			deleteBranch: true,
			force: true,
		});
		expect(result.success).toBe(true);
		expect(result.worktreeRemoved).toBe(true);
		expect(result.branchDeleted).toBe(false);
		expect(result.warnings).toEqual([]);
	});

	test("worktree-removal timeout carries its phase into the reported error", async () => {
		// The Sentry event for HOST-SERVICE-17 / -47 is this TRPCError, and its
		// message is the pool's timeout text verbatim — so a phase named there
		// is a phase named in the report. Without this link the label would
		// stop at the pool and never reach anyone triaging.
		const poolTimeout = new WorkerTaskError(
			'[host-worker] Task "git/removeWorktree" timed out after 120000ms in phase "worktree-remove"',
		);
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-repo-"));
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath: "/branch/wt",
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				removeWorktree: () => Promise.reject(poolTimeout),
			});
			const caller = workspaceCleanupRouter.createCaller(ctx);

			const error = await caller
				.destroy({ workspaceId: "ws-1", deleteBranch: false, force: true })
				.then(() => null)
				.catch((err: Error) => err);

			// Built from the pool error rather than restated, so the two halves
			// cannot drift; the pool's exact wording is pinned by the phase tests
			// in src/workers/host-worker-pool.test.ts.
			expect(error?.message).toBe(
				`Failed to verify worktree removal at /branch/wt: ${poolTimeout.message}`,
			);
			expect(error?.message).toContain('in phase "worktree-remove"');
		} finally {
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("preflight pool timeout fails closed instead of skipping the dirty check", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/branch/wt",
				branch: "feature",
			},
			project: { id: "p-1", repoPath: "/repo" },
			// Default-named WorkerTaskError = pool infrastructure failure
			// (timeout) — dirty-state unknown, so the destroy must not proceed.
			worktreeState: () =>
				Promise.reject(
					new WorkerTaskError(
						'Task "git/worktreeState" timed out after 15000ms',
					),
				),
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		await expect(
			caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: false,
			}),
		).rejects.toThrow(/Couldn't verify worktree state/);
	});

	test("preflight git failure (missing worktree) still proceeds idempotently", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/missing/wt",
				branch: "feature",
			},
			project: { id: "p-1", repoPath: "/repo" },
			// Plain git error (handler-thrown) — cleanup handles missing state.
			worktreeState: () => Promise.reject(new Error("fatal: not a git repo")),
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.destroy({
			workspaceId: "ws-1",
			deleteBranch: false,
			force: false,
		});
		expect(result.success).toBe(true);
	});

	test("sqlite archive failure fails the destroy (the archive is the commit point)", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-1",
				projectId: "p-1",
				worktreePath: "/branch/wt",
				branch: "feature",
			},
			project: { id: "p-1", repoPath: "/repo" },
			dbUpdateThrows: true,
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		await expect(
			caller.destroy({
				workspaceId: "ws-1",
				deleteBranch: false,
				force: true,
			}),
		).rejects.toThrow(/sqlite update boom/);
	});

	test("session destroy archives the row like any other workspace", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-session",
				projectId: null,
				worktreePath: "/missing/session-dir",
				branch: "main",
				type: "session",
			},
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		const result = await caller.destroy({
			workspaceId: "ws-session",
			deleteBranch: false,
			force: true,
		});
		expect(result.success).toBe(true);
		const events = ctx.__mocks.broadcastWorkspaceChanged.mock.calls.map(
			(call) => (call[0] as { eventType: string }).eventType,
		);
		expect(events).toEqual(["deleted"]);
	});

	test("the archive commit point applies to sessions too", async () => {
		const ctx = makeCtx({
			workspace: {
				id: "ws-session",
				projectId: null,
				worktreePath: "/missing/session-dir",
				branch: "main",
				type: "session",
			},
			dbUpdateThrows: true,
		});
		const caller = workspaceCleanupRouter.createCaller(ctx);
		await expect(
			caller.destroy({
				workspaceId: "ws-session",
				deleteBranch: false,
				force: true,
			}),
		).rejects.toThrow(/sqlite update boom/);
	});
});

describe("workspace.delete (CLI/SDK/MCP surface)", () => {
	beforeEach(() => __testDestroysInFlight.clear());

	test("an id this host does not have succeeds but reports found: false", async () => {
		const caller = workspaceRouter.createCaller(makeCtx({}));

		const result = await caller.delete({ id: "5a17058b" });

		expect(result).toMatchObject({ success: true, found: false });
	});

	test("a delete skips the teardown the archive already ran", async () => {
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-torn-down-"));
		const worktreePath = join(repo, "worktree");
		mkdirSync(worktreePath);
		const steps: string[] = [];
		cleanupTeardownOps.runTeardown = async () => {
			steps.push("teardown");
			return { status: "ok" };
		};
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath,
					branch: "feature",
					teardownRanAt: 1,
				},
				project: { id: "p-1", repoPath: repo },
				removeWorktree: async () => {
					steps.push("remove worktree");
					rmSync(worktreePath, { recursive: true, force: true });
					return { stillRegistered: false };
				},
			});

			await workspaceRouter.createCaller(ctx).delete({ id: "ws-1" });

			expect(steps).toEqual(["remove worktree"]);
			expect(
				ctx.__mocks.broadcastWorkspaceDeletionCommitted,
			).toHaveBeenCalledWith("ws-1");
		} finally {
			Object.assign(cleanupTeardownOps, realTeardownOps);
			rmSync(repo, { recursive: true, force: true });
		}
	});

	test("teardown runs while the worktree exists, and its failure is reported", async () => {
		const repo = mkdtempSync(join(tmpdir(), "workspace-delete-teardown-"));
		const worktreePath = join(repo, "worktree");
		mkdirSync(worktreePath);
		const steps: string[] = [];
		cleanupTeardownOps.runTeardown = async (options) => {
			steps.push(
				existsSync(options.worktreePath)
					? "teardown with worktree"
					: "teardown without worktree",
			);
			return {
				status: "failed",
				exitCode: 3,
				signal: null,
				timedOut: false,
				outputTail: "neon branch delete failed",
			};
		};
		try {
			const ctx = makeCtx({
				workspace: {
					id: "ws-1",
					projectId: "p-1",
					worktreePath,
					branch: "feature",
				},
				project: { id: "p-1", repoPath: repo },
				removeWorktree: async () => {
					steps.push("remove worktree");
					rmSync(worktreePath, { recursive: true, force: true });
					return { stillRegistered: false };
				},
			});

			const result = await workspaceRouter
				.createCaller(ctx)
				.delete({ id: "ws-1" });

			expect(steps).toEqual(["teardown with worktree", "remove worktree"]);
			expect(result.found).toBe(true);
			expect(result.warnings).toContain(
				"Teardown script failed (exit code 3): neon branch delete failed",
			);
		} finally {
			Object.assign(cleanupTeardownOps, realTeardownOps);
			rmSync(repo, { recursive: true, force: true });
		}
	});
});
