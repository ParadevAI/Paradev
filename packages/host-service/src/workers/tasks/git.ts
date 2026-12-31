// git/* worker tasks. Handlers build their own SimpleGit — the worker spawns
// the git subprocesses itself, so stdout draining AND parsing leave the
// host-service event loop. Credential env is resolved in-process (it needs
// the credential provider) and crosses as plain data.

import { existsSync, lstatSync } from "node:fs";
import { copyFile, mkdtemp, rm, stat, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ParsedGitHubRemote } from "@superset/shared/github-remote";
import {
	detectExternalWorktrees,
	EXTERNAL_WORKTREE_SOURCES,
	type ExternalWorktreeRepo,
} from "../../projects/external-worktrees/index.ts";
import {
	getGitAuthorName,
	type ResolvedGitInfo,
	readGitIdentity,
} from "../../runtime/git/identity.ts";
import { resolveRef, resolveUpstream } from "../../runtime/git/refs.ts";
import { resolveSnapshotDestinations } from "../../runtime/git/resolve-github-remote.ts";
import { saveUncommittedChanges } from "../../runtime/git/save-uncommitted-changes.ts";
import { createUserSimpleGit } from "../../runtime/git/simple-git.ts";
import { isMissingPath } from "../../runtime/path-state/index.ts";
import {
	readWorkspaceRefs,
	type WorkspaceRefsSnapshot,
} from "../../runtime/pull-requests/utils/workspace-refs.ts";
import type { ChangedFile } from "../../trpc/router/git/types.ts";
import type { BaseRefFetchTarget } from "../../trpc/router/git/utils/base-ref-freshness.ts";
import { buildDiffPatch } from "../../trpc/router/git/utils/diff-patch.ts";
import {
	type DiffSide,
	diffSideObjectSpec,
	readDiffSideBlob,
} from "../../trpc/router/git/utils/diff-side-blob.ts";
import {
	type DiffCategory,
	getChangedFilesForDiff,
	getDefaultBranchName,
	loadFileDiffContent,
	mapWithConcurrency,
	resolveDiffCategoryRefs,
} from "../../trpc/router/git/utils/git-helpers.ts";
import type { GitStatusSnapshotComputation } from "../../trpc/router/git/utils/git-status.ts";
import { getGitStatusSnapshot } from "../../trpc/router/git/utils/git-status.ts";
import type { GitStatusPartial } from "../../trpc/router/git/utils/git-status-partial/index.ts";
import { getGitStatusPartial } from "../../trpc/router/git/utils/git-status-partial/index.ts";
import { addBranchWorktree } from "../../trpc/router/workspace-creation/shared/add-branch-worktree.ts";
import { listWorktreeBranches } from "../../trpc/router/workspace-creation/shared/branch-search.ts";
import { enablePushAutoSetupRemote } from "../../trpc/router/workspace-creation/shared/git-config.ts";
import {
	listGitWorktrees,
	normalizeWorktreePath,
	parseWorktreeList,
} from "../../trpc/router/workspace-creation/shared/worktree-list.ts";
import {
	prepareWorktreePath,
	resolveWorktreePathCase,
} from "../../trpc/router/workspace-creation/shared/worktree-paths.ts";
import { defineWorkerTask } from "../define-worker-task.ts";
import { monitorWorktreeRemoval } from "./worktree-removal-progress.ts";

// How many `git show` pairs run at once for a bulk diff request. Each pair
// is its own SimpleGit instance so slots genuinely run concurrently
// (simple-git serializes commands within one instance).
const DIFF_BULK_CONCURRENCY = 8;

export interface GitTaskEnv {
	[key: string]: string;
}

export const gitStatusSnapshotTask = defineWorkerTask<
	{ worktreePath: string; baseBranch?: string; gitEnv: GitTaskEnv },
	GitStatusSnapshotComputation
>({
	type: "git/getStatusSnapshot",
	handler: async ({ worktreePath, baseBranch, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		return getGitStatusSnapshot({ git, worktreePath, baseBranch });
	},
});

export const gitStatusPartialTask = defineWorkerTask<
	{ worktreePath: string; paths: string[]; gitEnv: GitTaskEnv },
	GitStatusPartial
>({
	type: "git/getStatusPartial",
	handler: async ({ worktreePath, paths, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		return getGitStatusPartial({ git, worktreePath, paths });
	},
});

export const gitFetchBaseRefTask = defineWorkerTask<
	{
		worktreePath: string;
		target: BaseRefFetchTarget;
		gitEnv: GitTaskEnv;
	},
	void
>({
	type: "git/fetchBaseRef",
	handler: async ({ worktreePath, target, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		await git.fetch([target.remote, target.branch, "--quiet", "--no-tags"]);
	},
});

export const gitCommitFilesTask = defineWorkerTask<
	{
		worktreePath: string;
		commitHash: string;
		fromHash?: string;
		includeFrom?: boolean;
		gitEnv: GitTaskEnv;
	},
	ChangedFile[]
>({
	type: "git/getCommitFiles",
	handler: async ({
		worktreePath,
		commitHash,
		fromHash,
		includeFrom,
		gitEnv,
	}) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		const refs = await resolveDiffCategoryRefs(git, "commit", {
			commitHash,
			fromHash,
			includeFrom,
		});
		if (!refs.fromRef || !refs.toRef) {
			throw new Error("Could not resolve commit diff refs");
		}
		return getChangedFilesForDiff(git, [refs.fromRef, refs.toRef]);
	},
});

// Bulk sibling of the single-file diff path: resolves the category's shared
// refs once, then loads every requested file's diff with bounded
// concurrency — all inside this worker, so a several-hundred-file changeset
// never spawns its `git show` processes on the host-service event loop.
export const gitDiffBulkTask = defineWorkerTask<
	{
		worktreePath: string;
		paths: string[];
		category: DiffCategory;
		baseBranch?: string;
		commitHash?: string;
		fromHash?: string;
		includeFrom?: boolean;
		gitEnv: GitTaskEnv;
	},
	{
		diffs: Array<{
			path: string;
			oldFile: { name: string; contents: string };
			newFile: { name: string; contents: string };
		}>;
	}
>({
	type: "git/getDiffBulk",
	handler: async ({
		worktreePath,
		paths,
		category,
		baseBranch,
		commitHash,
		fromHash,
		includeFrom,
		gitEnv,
	}) => {
		const refs = await resolveDiffCategoryRefs(
			createUserSimpleGit(worktreePath, { env: gitEnv }),
			category,
			{ baseBranch, commitHash, fromHash, includeFrom },
		);

		const diffs = await mapWithConcurrency(
			paths,
			DIFF_BULK_CONCURRENCY,
			async (path) => {
				const git = createUserSimpleGit(worktreePath, { env: gitEnv });
				const { oldFile, newFile } = await loadFileDiffContent(
					git,
					worktreePath,
					category,
					path,
					refs,
				);
				return { path, oldFile, newFile };
			},
		);

		return { diffs };
	},
});

// Whole-category patch for the Changes pane. `git diff` runs here rather
// than on the host-service event loop, and the patch is a fraction of the
// bytes `getDiffBulk` moves — hunks with three lines of context instead of
// two complete copies of every changed file.
export const gitDiffPatchTask = defineWorkerTask<
	{
		worktreePath: string;
		category: DiffCategory;
		paths?: string[];
		untrackedPaths?: string[];
		baseBranch?: string;
		commitHash?: string;
		fromHash?: string;
		includeFrom?: boolean;
		gitEnv: GitTaskEnv;
	},
	{ patch: string }
>({
	type: "git/getDiffPatch",
	handler: async ({
		worktreePath,
		category,
		paths,
		untrackedPaths,
		baseBranch,
		commitHash,
		fromHash,
		includeFrom,
		gitEnv,
	}) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		const refs = await resolveDiffCategoryRefs(git, category, {
			baseBranch,
			commitHash,
			fromHash,
			includeFrom,
		});
		const patch = await buildDiffPatch({
			cwd: worktreePath,
			env: gitEnv,
			category,
			refs,
			paths,
			untrackedPaths,
		});
		return { patch };
	},
});

export type DiffSideBlobResult =
	| { kind: "missing" }
	| {
			kind: "bytes";
			/** base64; null when the blob is over the cap */
			content: string | null;
			byteLength: number;
			exceededLimit: boolean;
	  };

export const gitDiffSideBlobTask = defineWorkerTask<
	{
		worktreePath: string;
		category: DiffCategory;
		side: DiffSide;
		path: string;
		maxBytes: number;
		baseBranch?: string;
		commitHash?: string;
		fromHash?: string;
		includeFrom?: boolean;
		gitEnv: GitTaskEnv;
	},
	DiffSideBlobResult
>({
	type: "git/readDiffSideBlob",
	handler: async ({
		worktreePath,
		category,
		side,
		path,
		maxBytes,
		baseBranch,
		commitHash,
		fromHash,
		includeFrom,
		gitEnv,
	}) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		const refs = await resolveDiffCategoryRefs(git, category, {
			baseBranch,
			commitHash,
			fromHash,
			includeFrom,
		});
		const spec = diffSideObjectSpec(category, side, path, refs);
		if (!spec) return { kind: "missing" };
		const blob = await readDiffSideBlob(git, spec, maxBytes);
		if (blob.kind === "missing") return { kind: "missing" };
		return {
			kind: "bytes",
			content: blob.content?.toString("base64") ?? null,
			byteLength: blob.byteLength,
			exceededLimit: blob.exceededLimit,
		};
	},
});

export const gitWorkspaceRefsTask = defineWorkerTask<
	{ worktreePath: string; gitEnv: GitTaskEnv },
	WorkspaceRefsSnapshot
>({
	type: "git/readWorkspaceRefs",
	handler: async ({ worktreePath, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		return readWorkspaceRefs(git);
	},
});

export const gitIdentityTask = defineWorkerTask<
	{ shellEnv: GitTaskEnv },
	ResolvedGitInfo
>({
	type: "git/readGitIdentity",
	handler: ({ shellEnv }) => readGitIdentity(shellEnv),
});

/**
 * Repository-scoped `user.name`, unlike `gitIdentityTask` (which reads the
 * home-directory/global identity). A repo can locally override `user.name`,
 * so branch-prefix resolution must read the same repo `create` binds its
 * on-loop client to — reading the global identity instead would let the
 * "author" prefix disagree between the branch `create` makes and the one an
 * AI/derived rename or live preview later proposes for it.
 */
export const gitAuthorNameTask = defineWorkerTask<
	{ worktreePath: string },
	string | null
>({
	type: "git/readAuthorName",
	handler: ({ worktreePath }) =>
		getGitAuthorName(createUserSimpleGit(worktreePath)),
});

// Delete-preview + destroy-preflight state for workspace cleanup.
// Unpushed-commit detection uses `rev-list --not --remotes` so brand-new
// branches with no upstream still report unpushed commits correctly.
export const gitWorktreeStateTask = defineWorkerTask<
	{
		worktreePath: string;
		gitEnv: GitTaskEnv;
		// Session repos have no remote, so `--not --remotes` counts every
		// commit and the initial scaffold commit would read as "unpushed"
		// forever. This treats exactly one commit as the empty baseline.
		ignoreInitialCommit?: boolean;
		failOnUnknownCommits?: boolean;
	},
	{ hasChanges: boolean; hasUnpushedCommits: boolean }
>({
	type: "git/worktreeState",
	handler: async ({
		worktreePath,
		gitEnv,
		ignoreInitialCommit,
		failOnUnknownCommits,
	}) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		const status = await git.status();
		let hasUnpushedCommits = false;
		try {
			const result = await git.raw([
				"rev-list",
				"--count",
				"HEAD",
				"--not",
				"--remotes",
			]);
			const count = Number.parseInt(result.trim(), 10);
			hasUnpushedCommits =
				Number.isFinite(count) && count > (ignoreInitialCommit ? 1 : 0);
		} catch (err) {
			if (failOnUnknownCommits) throw err;
		}
		return { hasChanges: !status.isClean(), hasUnpushedCommits };
	},
});

export const gitSaveUncommittedChangesTask = defineWorkerTask<
	{ worktreePath: string; gitEnv: GitTaskEnv; ref: string; message: string },
	{ commit: string } | null
>({
	type: "git/saveUncommittedChanges",
	handler: (input) => saveUncommittedChanges(input),
});

export const gitWorktreeRemoveTask = defineWorkerTask<
	{
		repoPath: string;
		worktreePath: string;
		gitEnv: GitTaskEnv;
		/** false lets git refuse a worktree with uncommitted changes. */
		force?: boolean;
		expectedBranch?: string;
	},
	{
		stillRegistered: boolean;
		removeError?: string;
		branchHead?: string;
	}
>({
	type: "git/removeWorktree",
	// This task outlives its caller's budget in the field (HOST-SERVICE-17,
	// HOST-SERVICE-47) and the timeout named only the budget. Its steps stall
	// for unrelated reasons, so each announces itself before starting and the
	// pool names the last one in the timeout error.
	handler: async (
		{ repoPath, worktreePath, gitEnv, force = true, expectedBranch },
		reportPhase,
		inlineSignal,
	) => {
		// Labelled from the first statement so every moment of the handler
		// falls under some phase — an unlabelled timeout would be
		// indistinguishable from one reported by a build without this.
		reportPhase?.("resolve-path");
		const git = createUserSimpleGit(repoPath, {
			env: gitEnv,
			abort: inlineSignal,
		});
		// Canonicalize parent aliases (macOS /var), but never hand Git the
		// destination of a symlink substituted for the worktree itself.
		const storedPath = resolve(worktreePath);
		if (lstatSync(storedPath, { throwIfNoEntry: false })?.isSymbolicLink()) {
			throw new Error("Refusing to remove a worktree through a symbolic link");
		}
		const target = normalizeWorktreePath(storedPath);
		let branchHead: string | undefined;
		if (expectedBranch) {
			reportPhase?.("verify-branch");
			const registered = (await listGitWorktrees(git)).find(
				(w) => normalizeWorktreePath(w.path) === target,
			);
			if (registered?.branch === expectedBranch && registered.head) {
				branchHead = registered.head;
			}
		}
		// The registry read below decides "registered or not" (the command's
		// exit text is locale- and version-dependent), but registration is
		// not the whole story: git can unregister the worktree and still fail
		// partway through its recursive delete (#6730). Keep the error — it
		// is the only record of why files were left behind — and let the
		// caller re-check the disk. `--force --force` also unregisters a
		// worktree whose directory is already gone, so no separate prune
		// (which would clobber other stale worktrees' metadata) is needed.
		reportPhase?.("worktree-remove");
		let removeError: string | undefined;
		const stopMonitoring = force
			? monitorWorktreeRemoval(target, () =>
					reportPhase?.("worktree-remove", true),
				)
			: undefined;
		await git
			.raw(
				force
					? ["worktree", "remove", "--force", "--force", target]
					: ["worktree", "remove", target],
			)
			.catch((err: unknown) => {
				removeError = (err instanceof Error ? err.message : String(err)).trim();
				console.warn("[git/removeWorktree] git worktree remove failed", {
					target,
					error: removeError,
				});
			})
			.finally(stopMonitoring);
		// A `worktree list` failure throws out of the task: the post-remove
		// state is unknown and the caller must not treat it as removed.
		reportPhase?.("worktree-list");
		const raw = await git.raw(["worktree", "list", "--porcelain"]);
		return {
			stillRegistered: parseWorktreeList(raw).some(
				(w) => normalizeWorktreePath(w.path) === target,
			),
			removeError,
			branchHead,
		};
	},
});

export const gitDeleteBranchTask = defineWorkerTask<
	{
		repoPath: string;
		branch: string;
		expectedHead: string;
		gitEnv: GitTaskEnv;
	},
	{ deleted: boolean }
>({
	type: "git/deleteLocalBranch",
	handler: async ({ repoPath, branch, expectedHead, gitEnv }) => {
		const git = createUserSimpleGit(repoPath, { env: gitEnv });
		// `branch --list` exits 0 whether or not the branch exists (empty
		// output when absent), so an absent ref — renamed, pruned, or never
		// materialized — already satisfies the goal, while a thrown failure
		// propagates instead of being misread as "already deleted".
		const listed = await git.raw([
			"branch",
			"--list",
			"--format=%(objectname)",
			"--",
			branch,
		]);
		if (listed.trim().length === 0) return { deleted: false };
		if (listed.trim() !== expectedHead) {
			throw new Error("The branch moved during workspace deletion");
		}
		await git.raw(["branch", "-D", "--", branch]);
		return { deleted: true };
	},
});

/**
 * Whether an automatically named branch can still be renamed: checked out
 * in the worktree, no upstream, and no remote branch of the same name.
 */
export const gitAutomaticBranchRenamableTask = defineWorkerTask<
	{ worktreePath: string; branch: string; gitEnv: GitTaskEnv },
	{ renamable: boolean }
>({
	type: "git/automaticBranchRenamable",
	handler: async ({ worktreePath, branch, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		const [head, upstream, remoteBranches] = await Promise.all([
			git.raw(["branch", "--show-current"]),
			git.raw(["for-each-ref", "--format=%(upstream)", `refs/heads/${branch}`]),
			git.raw(["for-each-ref", "--format=%(refname)", "refs/remotes"]),
		]);
		return {
			renamable:
				head.trim() === branch &&
				!upstream.trim() &&
				!remoteBranches
					.split("\n")
					.some((ref) => ref.replace(/^refs\/remotes\/[^/]+\//, "") === branch),
		};
	},
});

export const gitRenameBranchTask = defineWorkerTask<
	{ worktreePath: string; from: string; to: string; gitEnv: GitTaskEnv },
	void
>({
	type: "git/renameBranch",
	handler: async ({ worktreePath, from, to, gitEnv }) => {
		await createUserSimpleGit(worktreePath, { env: gitEnv }).raw([
			"branch",
			"-m",
			from,
			to,
		]);
	},
});

/** Branch names `git switch` can resolve without a fetch: local, or tracked from origin. */
async function knownBranchNames(
	git: ReturnType<typeof createUserSimpleGit>,
): Promise<Set<string>> {
	const refs = await git.raw([
		"for-each-ref",
		"--format=%(refname)",
		"refs/heads",
		"refs/remotes/origin",
	]);
	return new Set(
		refs
			.split("\n")
			.map((ref) => ref.replace(/^refs\/(heads|remotes\/origin)\//, "").trim())
			.filter(Boolean),
	);
}

export const gitCheckoutBranchTask = defineWorkerTask<
	{ worktreePath: string; branch: string; gitEnv: GitTaskEnv },
	| { ok: true }
	| {
			ok: false;
			reason: "dirty" | "held-elsewhere" | "fetch-failed" | "not-found";
	  }
>({
	type: "git/checkoutBranch",
	handler: async ({ worktreePath, branch, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		if (!(await git.status()).isClean()) return { ok: false, reason: "dirty" };
		const holder = parseWorktreeList(
			await git.raw(["worktree", "list", "--porcelain"]),
		).find((worktree) => worktree.branch === branch);
		if (
			holder &&
			normalizeWorktreePath(holder.path) !== normalizeWorktreePath(worktreePath)
		) {
			return { ok: false, reason: "held-elsewhere" };
		}
		if (!(await knownBranchNames(git)).has(branch)) {
			try {
				await git.fetch(["origin", branch]);
			} catch (error) {
				if (!/couldn't find remote ref/i.test(String(error))) {
					return { ok: false, reason: "fetch-failed" };
				}
			}
		}
		try {
			await git.raw(["switch", branch]);
		} catch {
			return { ok: false, reason: "not-found" };
		}
		return { ok: true };
	},
});

export const gitFetchBranchesTask = defineWorkerTask<
	{
		worktreePath: string;
		branches: string[];
		/** Skip the branches `git switch` can already resolve. */
		missingOnly: boolean;
		gitEnv: GitTaskEnv;
	},
	{ fetched: string[] }
>({
	type: "git/fetchBranches",
	handler: async ({ worktreePath, branches, missingOnly, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		let wanted = branches;
		if (missingOnly) {
			const known = await knownBranchNames(git);
			wanted = branches.filter((branch) => !known.has(branch));
		}
		if (wanted.length > 0) await git.fetch(["origin", ...wanted]);
		return { fetched: wanted };
	},
});

export const gitStagePathsTask = defineWorkerTask<
	{
		worktreePath: string;
		paths: string[];
		action: "stage" | "unstage";
		gitEnv: GitTaskEnv;
	},
	{ success: true }
>({
	type: "git/stagePaths",
	handler: async ({ worktreePath, paths, action, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		// Paths come from status output, not from a pathspec the user typed;
		// without this, a name like `:(glob)**` would match the whole tree.
		const command = action === "stage" ? ["add", "-A"] : ["reset", "HEAD"];
		await git.raw(["--literal-pathspecs", ...command, "--", ...paths]);
		return { success: true };
	},
});

export const gitCommitTask = defineWorkerTask<
	{
		worktreePath: string;
		message: string;
		stageAll: boolean;
		gitEnv: GitTaskEnv;
	},
	{ ok: true; hash: string } | { ok: false; reason: "nothing-to-commit" }
>({
	type: "git/commit",
	handler: async ({ worktreePath, message, stageAll, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		if (stageAll) await git.raw(["add", "-A"]);
		// Read the staged file list instead of `--quiet` exit codes:
		// simple-git treats a non-zero exit with empty stderr as success, so
		// `diff --quiet`'s exit-1 signal never surfaces as a rejection.
		const staged = (await git.raw(["diff", "--cached", "--name-only"])).trim();
		if (!staged) return { ok: false, reason: "nothing-to-commit" };
		await git.raw(["commit", "-m", message]);
		const hash = (await git.revparse(["HEAD"])).trim();
		return { ok: true, hash };
	},
});

export const gitPushTask = defineWorkerTask<
	{
		worktreePath: string;
		/** The workspace's linked PR head branch, when one exists. */
		linkedPrHeadBranch: string | null;
		gitEnv: GitTaskEnv;
	},
	{ ok: true } | { ok: false; reason: "detached-head" | "no-remote" }
>({
	type: "git/push",
	handler: async ({ worktreePath, linkedPrHeadBranch, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		const branch = (
			await git.revparse(["--abbrev-ref", "HEAD"]).catch(() => "")
		).trim();
		if (!branch || branch === "HEAD")
			return { ok: false, reason: "detached-head" };

		// Workspace branches fork from the base branch, so git's
		// autoSetupMerge usually leaves them tracking e.g. origin/main — a
		// plain `git push` refuses that name mismatch, and honoring it would
		// mean pushing to main. But a different-name upstream is deliberate
		// for PR-checkout workspaces (local alice/feature-x tracking the PR
		// head feature-x), so the linked PR's head branch decides: matching
		// upstream → push to it; anything else → publish under the branch's
		// own name and re-point the upstream there (v1's push flow).
		// Config, not `@{upstream}`, names the upstream: a fork tracked by URL
		// (as `gh pr checkout` leaves it) has no remote-tracking ref.
		const upstream = await resolveUpstream(git, branch);
		const remoteUpstream = upstream?.remote === "." ? null : upstream;

		if (remoteUpstream?.remoteBranch === branch) {
			await git.raw(["push"]);
			return { ok: true };
		}

		const remotes = await git.getRemotes(false).catch(() => []);
		const remote =
			remoteUpstream?.remote ??
			remotes.find((r) => r.name === "origin")?.name ??
			remotes[0]?.name;
		if (!remote) return { ok: false, reason: "no-remote" };

		if (remoteUpstream && linkedPrHeadBranch === remoteUpstream.remoteBranch) {
			// PR checkout: the upstream deliberately points at the PR's head
			// under a different local name. Push there and keep the tracking.
			await git.raw([
				"push",
				remote,
				`HEAD:refs/heads/${remoteUpstream.remoteBranch}`,
			]);
			return { ok: true };
		}

		// HEAD refspec avoids resolving the branch name as a local ref —
		// more reliable in worktrees (mirrors v1's pushWithSetUpstream).
		await git.raw([
			"push",
			"--set-upstream",
			remote,
			`HEAD:refs/heads/${branch}`,
		]);
		return { ok: true };
	},
});

export const gitPrHeadBaseTask = defineWorkerTask<
	{ worktreePath: string; gitEnv: GitTaskEnv },
	{
		head: string | null;
		configuredBase: string | null;
		defaultBranch: string | null;
	}
>({
	type: "git/prHeadBase",
	handler: async ({ worktreePath, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		const rawHead = (
			await git.revparse(["--abbrev-ref", "HEAD"]).catch(() => "")
		).trim();
		const head = !rawHead || rawHead === "HEAD" ? null : rawHead;
		const configuredBase = head
			? (
					await git.raw(["config", `branch.${head}.base`]).catch(() => "")
				).trim() || null
			: null;
		return {
			head,
			configuredBase,
			defaultBranch: await getDefaultBranchName(git),
		};
	},
});

export type RestoreWorktreeResult =
	| { kind: "restored" | "already-registered"; worktreePath: string }
	| { kind: "registered-elsewhere"; path: string }
	| { kind: "path-occupied" }
	| { kind: "branch-missing" }
	| { kind: "fetch-failed" };

const RESTORE_FETCH_TIMEOUT_MS = 15_000;

async function fetchRemoteBranch(args: {
	repoPath: string;
	remoteName: string;
	branch: string;
	gitEnv: GitTaskEnv;
}): Promise<"looked" | "unreachable"> {
	const { repoPath, remoteName, branch, gitEnv } = args;
	const git = createUserSimpleGit(repoPath, {
		env: gitEnv,
		timeout: { block: RESTORE_FETCH_TIMEOUT_MS },
	});
	const remotes = await git.getRemotes();
	if (!remotes.some((remote) => remote.name === remoteName)) return "looked";
	try {
		await git.fetch([
			remoteName,
			`refs/heads/${branch}:refs/remotes/${remoteName}/${branch}`,
			"--quiet",
			"--no-tags",
		]);
		return "looked";
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (message.includes("couldn't find remote ref")) return "looked";
		console.warn(`[git/restoreWorktree] fetch ${branch} failed:`, err);
		return "unreachable";
	}
}

/** Re-create an archived workspace's worktree on its existing branch. */
export const gitRestoreWorktreeTask = defineWorkerTask<
	{
		repoPath: string;
		worktreePath: string;
		branch: string;
		remoteName: string;
		sparsePaths: string[];
		gitEnv: GitTaskEnv;
	},
	RestoreWorktreeResult
>({
	type: "git/restoreWorktree",
	handler: async ({
		repoPath,
		worktreePath,
		branch,
		remoteName,
		sparsePaths,
		gitEnv,
	}) => {
		const git = createUserSimpleGit(repoPath, { env: gitEnv });
		await git
			.raw(["worktree", "prune"])
			.catch((err: unknown) =>
				console.warn("[git/restoreWorktree] worktree prune failed:", err),
			);
		const registeredPath = (await listWorktreeBranches(git)).worktreeMap.get(
			branch,
		);
		if (registeredPath) {
			return normalizeWorktreePath(registeredPath) ===
				normalizeWorktreePath(worktreePath)
				? {
						kind: "already-registered",
						worktreePath: await resolveWorktreePathCase(worktreePath),
					}
				: { kind: "registered-elsewhere", path: registeredPath };
		}
		if (!isMissingPath(worktreePath)) return { kind: "path-occupied" };

		let ref = await resolveRef(git, branch, { remote: remoteName });
		if (ref?.kind !== "local" && ref?.kind !== "remote-tracking") {
			const fetched = await fetchRemoteBranch({
				repoPath,
				remoteName,
				branch,
				gitEnv,
			});
			if (fetched === "unreachable") return { kind: "fetch-failed" };
			ref = await resolveRef(git, branch, { remote: remoteName });
		}
		if (ref?.kind !== "local" && ref?.kind !== "remote-tracking") {
			return { kind: "branch-missing" };
		}
		worktreePath = await prepareWorktreePath(worktreePath);
		await addBranchWorktree({
			git,
			plan: {
				branch: ref.shortName,
				startPoint: ref,
				usedExistingBranch: true,
			},
			worktreePath,
			sparsePaths,
		});
		await enablePushAutoSetupRemote(git, worktreePath, "[git/restoreWorktree]");
		return { kind: "restored", worktreePath };
	},
});

export const gitDetectExternalWorktreesTask = defineWorkerTask<
	{ homeDir: string; trackedWorktreePaths: string[]; gitEnv: GitTaskEnv },
	ExternalWorktreeRepo[]
>({
	type: "git/detectExternalWorktrees",
	handler: ({ homeDir, trackedWorktreePaths, gitEnv }) =>
		detectExternalWorktrees({
			homeDir,
			sources: EXTERNAL_WORKTREE_SOURCES,
			trackedWorktreePaths: new Set(trackedWorktreePaths),
			listWorktrees: async (repoPath) =>
				parseWorktreeList(
					await createUserSimpleGit(repoPath, { env: gitEnv }).raw([
						"worktree",
						"list",
						"--porcelain",
					]),
				),
		}),
});

async function checkSnapshotState(git: ReturnType<typeof createUserSimpleGit>) {
	const dir = (await git.revparse(["--absolute-git-dir"])).trim();
	if (
		[
			"MERGE_HEAD",
			"CHERRY_PICK_HEAD",
			"REVERT_HEAD",
			"rebase-apply",
			"rebase-merge",
			"sequencer",
			"index.lock",
		].some((file) => existsSync(join(dir, file)))
	) {
		throw new Error("Finish the Git operation before moving this workspace");
	}
	return dir;
}

const SNAPSHOT_COMMIT_MESSAGE = "Work in progress, moved to a cloud workspace";
/** Used only when git has no identity of the user's own. */
const SNAPSHOT_IDENTITY = {
	GIT_AUTHOR_NAME: "Paradev",
	GIT_AUTHOR_EMAIL: "teleport@superset.sh",
	GIT_COMMITTER_NAME: "Paradev",
	GIT_COMMITTER_EMAIL: "teleport@superset.sh",
};

/** The remote a snapshot goes to (`origin`, else the first), and the GitHub identity of each push URL. */
export const gitSnapshotRemoteTask = defineWorkerTask<
	{ worktreePath: string; gitEnv: GitTaskEnv },
	{
		remote: string;
		pushUrls: string[];
		repositories?: (ParsedGitHubRemote | null)[];
		sshCommand?: string;
	} | null
>({
	type: "git/snapshotRemote",
	handler: async ({ worktreePath, gitEnv }) => {
		const git = createUserSimpleGit(worktreePath, { env: gitEnv });
		await checkSnapshotState(git);
		const remotes = await git.getRemotes(false);
		const remote =
			remotes.find((entry) => entry.name === "origin")?.name ??
			remotes[0]?.name;
		if (!remote) return null;
		const pushUrls = (
			await git.raw(["remote", "get-url", "--push", "--all", remote])
		)
			.split("\n")
			.map((url) => url.trim())
			.filter(Boolean);
		return {
			remote,
			pushUrls,
			...(await resolveSnapshotDestinations(git, pushUrls)),
		};
	},
});

/**
 * Pushes the worktree as it is now, with uncommitted and untracked files, to
 * `branch` on `remote`. The snapshot is staged in a separate index, so the
 * user's index, working tree and branch do not change.
 */
export const gitPushSnapshotTask = defineWorkerTask<
	{
		worktreePath: string;
		remote: string;
		branch: string;
		gitEnv: GitTaskEnv;
		aliasUrl?: string;
	},
	{ commit: string }
>({
	type: "git/pushSnapshot",
	handler: async ({ worktreePath, remote, branch, gitEnv, aliasUrl }) => {
		const scratch = await mkdtemp(join(tmpdir(), "superset-snapshot-"));
		try {
			const source = createUserSimpleGit(worktreePath, { env: gitEnv });
			const dir = await checkSnapshotState(source);
			const repoIndex = join(dir, "index");
			const index = join(scratch, "index");
			const before = await stat(repoIndex);
			const head = (await source.revparse(["HEAD"])).trim();
			await copyFile(repoIndex, index);

			const identity = await source
				.raw(["var", "GIT_COMMITTER_IDENT"])
				.then(() => ({}))
				.catch(() => SNAPSHOT_IDENTITY);
			const git = createUserSimpleGit(worktreePath, {
				env: {
					...gitEnv,
					...identity,
					GIT_INDEX_FILE: index,
				},
			});
			if (await git.raw(["ls-files", "-u", "-z"]))
				throw new Error("Resolve Git conflicts before moving this workspace");
			const files = await git.raw(["ls-files", "-v", "-z"]);
			if (files.split("\0").some((entry) => /^[a-zS] /.test(entry)))
				throw new Error(
					"Git index flags hide worktree changes. Clear assume-unchanged and skip-worktree before moving.",
				);
			const staged = (await git.raw(["write-tree"])).trim();
			await utimes(index, before.atime, Math.floor(before.mtimeMs / 1000));
			await git.raw(["add", "-A"]);
			const tree = (await git.raw(["write-tree"])).trim();
			const changed = async (from: string, to: string, ...options: string[]) =>
				(
					await git.raw([
						"diff-tree",
						"-r",
						"--no-renames",
						...options,
						"--name-only",
						"-z",
						from,
						to,
					])
				)
					.split("\0")
					.filter(Boolean);
			const stagedNames = new Set(await changed(head, staged));
			const workingNames = await changed(staged, tree);
			if (workingNames.some((name) => stagedNames.has(name)))
				throw new Error(
					"A file has both staged and unstaged changes. Commit or unstage it before moving.",
				);
			if (
				(await changed(head, tree, "--diff-filter=d")).some(
					(name) =>
						/(^|\/)\.env(?:\.|$)/i.test(name) &&
						!/\.env\.(example|sample|template)$/i.test(name),
				)
			)
				throw new Error(
					"The snapshot includes changes to an environment file. Review them before moving.",
				);
			const after = await stat(repoIndex);
			if (
				before.ino !== after.ino ||
				before.mtimeMs !== after.mtimeMs ||
				head !== (await source.revparse(["HEAD"])).trim()
			)
				throw new Error("Git changed while preparing the move. Try again.");
			const headTree = (await git.revparse([`${head}^{tree}`])).trim();
			const commit =
				tree === headTree
					? head
					: (
							await git.raw([
								"commit-tree",
								tree,
								"-p",
								head,
								"-m",
								SNAPSHOT_COMMIT_MESSAGE,
							])
						).trim();
			await checkSnapshotState(source);
			const urls = (
				await git.raw(["remote", "get-url", "--push", "--all", remote])
			)
				.trim()
				.split("\n");
			if (urls.length !== 1 || !urls[0])
				throw new Error("Moving a workspace needs exactly one push URL");
			if (aliasUrl && urls[0] !== aliasUrl)
				throw new Error("Snapshot push URL changed during the move");
			await git.raw(["push", "--", remote, `${commit}:refs/heads/${branch}`]);
			return { commit };
		} finally {
			await rm(scratch, { recursive: true, force: true });
		}
	},
});

export const gitTasks = [
	gitStatusSnapshotTask,
	gitStatusPartialTask,
	gitFetchBaseRefTask,
	gitCommitFilesTask,
	gitDiffBulkTask,
	gitDiffPatchTask,
	gitDiffSideBlobTask,
	gitWorkspaceRefsTask,
	gitIdentityTask,
	gitAuthorNameTask,
	gitWorktreeStateTask,
	gitWorktreeRemoveTask,
	gitSaveUncommittedChangesTask,
	gitDeleteBranchTask,
	gitAutomaticBranchRenamableTask,
	gitRenameBranchTask,
	gitCheckoutBranchTask,
	gitFetchBranchesTask,
	gitStagePathsTask,
	gitCommitTask,
	gitPushTask,
	gitSnapshotRemoteTask,
	gitPushSnapshotTask,
	gitPrHeadBaseTask,
	gitRestoreWorktreeTask,
	gitDetectExternalWorktreesTask,
];
