import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isMissingPath } from "../path-state";
import { createUserSimpleGit } from "./simple-git";

const FALLBACK_IDENTITY = {
	GIT_AUTHOR_NAME: "Paradev",
	GIT_AUTHOR_EMAIL: "noreply@paradev.sh",
	GIT_COMMITTER_NAME: "Paradev",
	GIT_COMMITTER_EMAIL: "noreply@paradev.sh",
};

const GITLINK_MODE = "160000";
export const NESTED_REPO_CODE = "NESTED_REPOSITORY";

function nestedRepositoryError() {
	return Object.assign(
		new Error("it contains a nested repository or submodule"),
		{
			code: NESTED_REPO_CODE,
		},
	);
}

export function archivedChangesRef(workspaceId: string): string {
	return `refs/paradev/archived/${workspaceId}`;
}

export function archivedChangesMessage(branch: string): string {
	return `Uncommitted changes on ${branch} when its archived workspace was deleted`;
}

function nulList(output: string): string[] {
	return output.split("\0").filter(Boolean);
}

/** Package managers fill this with checkouts that are not the user's work. */
const SKIPPED_IGNORED_DIRS = new Set(["node_modules"]);

async function containsGitDir(root: string): Promise<boolean> {
	const pending = [root];
	while (pending.length > 0) {
		const dir = pending.pop() as string;
		const entries = await readdir(dir, { withFileTypes: true }).catch(
			(err: NodeJS.ErrnoException) => {
				if (err.code === "ENOENT") return [];
				throw err;
			},
		);
		for (const entry of entries) {
			if (entry.name === ".git") return true;
			if (entry.isDirectory() && !SKIPPED_IGNORED_DIRS.has(entry.name)) {
				pending.push(join(dir, entry.name));
			}
		}
	}
	return false;
}

/**
 * Saves the worktree's uncommitted work to `ref` the way `git stash` does: a
 * commit of the index, and on top of it a commit of the worktree (untracked
 * files included, ignored files excluded). A detached HEAD is saved too, as
 * no branch holds it. Works on a copy of the index, so the worktree, its
 * index and its branch are not changed. Returns null when there is nothing
 * to save. Throws for a nested repository or submodule, whose own files and
 * commits these commits cannot hold.
 */
export async function saveUncommittedChanges({
	worktreePath,
	gitEnv,
	ref,
	message,
	copyIndex = copyFile,
}: {
	worktreePath: string;
	gitEnv: Record<string, string>;
	ref: string;
	message: string;
	copyIndex?: (from: string, to: string) => Promise<void>;
}): Promise<{ commit: string } | null> {
	const git = createUserSimpleGit(worktreePath, { env: gitEnv });
	const head = await git
		.raw(["rev-parse", "--verify", "--quiet", "HEAD"])
		.then((out) => out.trim() || null)
		.catch(() => null);
	const detached =
		head !== null &&
		(await git.raw(["branch", "--show-current"])).trim() === "";
	const indexPath = resolve(
		worktreePath,
		(await git.raw(["rev-parse", "--git-path", "index"])).trim(),
	);
	const hasIdentity = await git
		.raw(["var", "GIT_COMMITTER_IDENT"])
		.then(() => true)
		.catch(() => false);

	const ignoredDirs = nulList(
		await git.raw([
			"ls-files",
			"--others",
			"--ignored",
			"--exclude-standard",
			"--directory",
			"-z",
		]),
	).filter((path) => path.endsWith("/"));
	for (const dir of ignoredDirs) {
		if (SKIPPED_IGNORED_DIRS.has(dir.slice(0, -1).split("/").pop() ?? "")) {
			continue;
		}
		if (await containsGitDir(join(worktreePath, dir))) {
			throw nestedRepositoryError();
		}
	}

	const indexDir = await mkdtemp(join(tmpdir(), "paradev-archived-index-"));
	try {
		const tempIndex = join(indexDir, "index");
		const snapshotGit = createUserSimpleGit(worktreePath, {
			env: {
				...gitEnv,
				...(hasIdentity ? {} : FALLBACK_IDENTITY),
				GIT_INDEX_FILE: tempIndex,
			},
		});
		const copied = await copyIndex(indexPath, tempIndex).then(
			() => true,
			(err: NodeJS.ErrnoException) => {
				if (err.code === "ENOENT") return false;
				throw err;
			},
		);
		if (!copied && head) await snapshotGit.raw(["read-tree", head]);
		const indexTree = (await snapshotGit.raw(["write-tree"])).trim();
		const hasGitlink = async () =>
			nulList(await snapshotGit.raw(["ls-files", "--stage", "-z"])).some(
				(entry) => entry.startsWith(`${GITLINK_MODE} `),
			);
		if (await hasGitlink()) throw nestedRepositoryError();

		const flagged = nulList(await snapshotGit.raw(["ls-files", "-v", "-z"]));
		const assumedUnchanged = flagged
			.filter((entry) => /^[a-z] /.test(entry))
			.map((entry) => entry.slice(2));
		const skippedOnDisk = flagged
			.filter((entry) => /^[sS] /.test(entry))
			.map((entry) => entry.slice(2))
			.filter(
				(path) =>
					!isMissingPath(join(worktreePath, path), { followSymlinks: false }),
			);
		if (assumedUnchanged.length > 0) {
			await snapshotGit.raw([
				"update-index",
				"--no-assume-unchanged",
				"--",
				...assumedUnchanged,
			]);
		}
		if (skippedOnDisk.length > 0) {
			await snapshotGit.raw([
				"update-index",
				"--no-skip-worktree",
				"--",
				...skippedOnDisk,
			]);
		}
		await snapshotGit.raw(["add", "--all"]);

		const staged = nulList(
			await snapshotGit.raw(["ls-files", "--stage", "-z"]),
		);
		if (await hasGitlink()) throw nestedRepositoryError();
		const worktreeTree = (await snapshotGit.raw(["write-tree"])).trim();

		if (head) {
			const headTree = (await git.raw(["rev-parse", `${head}^{tree}`])).trim();
			if (indexTree === headTree && worktreeTree === headTree) {
				if (!detached) return null;
				await git.raw(["update-ref", "-m", message, ref, head]);
				return { commit: head };
			}
		} else if (staged.length === 0) {
			return null;
		}

		const commitTree = async (tree: string, parents: string[]) =>
			(
				await snapshotGit.raw([
					"commit-tree",
					"--no-gpg-sign",
					tree,
					...parents.flatMap((parent) => ["-p", parent]),
					"-m",
					message,
				])
			).trim();
		const headParents = head ? [head] : [];
		const indexCommit = await commitTree(indexTree, headParents);
		const commit = await commitTree(worktreeTree, [
			...headParents,
			indexCommit,
		]);
		await snapshotGit.raw(["update-ref", "-m", message, ref, commit]);
		return { commit };
	} finally {
		await rm(indexDir, { recursive: true, force: true });
	}
}
