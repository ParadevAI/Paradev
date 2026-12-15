import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createUserSimpleGit } from "./simple-git";

const FALLBACK_IDENTITY = {
	GIT_AUTHOR_NAME: "Paradev",
	GIT_AUTHOR_EMAIL: "noreply@paradev.sh",
	GIT_COMMITTER_NAME: "Paradev",
	GIT_COMMITTER_EMAIL: "noreply@paradev.sh",
};

const GITLINK_MODE = "160000";

export function archivedChangesRef(workspaceId: string): string {
	return `refs/paradev/archived/${workspaceId}`;
}

export function archivedChangesMessage(branch: string): string {
	return `Uncommitted changes on ${branch} when its archived workspace was deleted`;
}

/**
 * Commits every uncommitted change in the worktree, untracked files included
 * and ignored files excluded, to `ref`. Uses a copy of the index, so the
 * worktree, its index and its branch are not changed. Returns null when
 * there is nothing to save. Throws for a nested repository or submodule,
 * whose own files and commits a commit here cannot hold.
 */
export async function saveUncommittedChanges({
	worktreePath,
	gitEnv,
	ref,
	message,
}: {
	worktreePath: string;
	gitEnv: Record<string, string>;
	ref: string;
	message: string;
}): Promise<{ commit: string } | null> {
	const git = createUserSimpleGit(worktreePath, { env: gitEnv });
	const head = await git
		.raw(["rev-parse", "--verify", "--quiet", "HEAD"])
		.then((out) => out.trim() || null)
		.catch(() => null);
	const indexPath = resolve(
		worktreePath,
		(await git.raw(["rev-parse", "--git-path", "index"])).trim(),
	);
	const hasIdentity = await git
		.raw(["var", "GIT_COMMITTER_IDENT"])
		.then(() => true)
		.catch(() => false);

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
		const copied = await copyFile(indexPath, tempIndex).then(
			() => true,
			() => false,
		);
		if (!copied && head) await snapshotGit.raw(["read-tree", head]);

		const assumedUnchanged = (await snapshotGit.raw(["ls-files", "-v", "-z"]))
			.split("\0")
			.filter((entry) => /^[a-z] /.test(entry))
			.map((entry) => entry.slice(2));
		if (assumedUnchanged.length > 0) {
			await snapshotGit.raw([
				"update-index",
				"--no-assume-unchanged",
				"--",
				...assumedUnchanged,
			]);
		}
		await snapshotGit.raw(["add", "--all"]);

		const staged = (await snapshotGit.raw(["ls-files", "--stage", "-z"]))
			.split("\0")
			.filter(Boolean);
		if (staged.some((entry) => entry.startsWith(`${GITLINK_MODE} `))) {
			throw new Error("it contains a nested repository or submodule");
		}
		if (!head && staged.length === 0) return null;

		const tree = (await snapshotGit.raw(["write-tree"])).trim();
		if (head) {
			const headTree = (await git.raw(["rev-parse", `${head}^{tree}`])).trim();
			if (tree === headTree) return null;
		}
		const commit = (
			await snapshotGit.raw([
				"commit-tree",
				"--no-gpg-sign",
				tree,
				...(head ? ["-p", head] : []),
				"-m",
				message,
			])
		).trim();
		await snapshotGit.raw(["update-ref", "-m", message, ref, commit]);
		return { commit };
	} finally {
		await rm(indexDir, { recursive: true, force: true });
	}
}
