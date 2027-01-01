import { afterEach, beforeEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	archivedChangesRef,
	saveUncommittedChanges,
} from "./save-uncommitted-changes";

let root: string;
let repo: string;
let worktree: string;
const gitEnv = { ...(process.env as Record<string, string>) };

function gitIn(cwd: string, ...args: string[]): string {
	return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}
const git = (...args: string[]) => gitIn(repo, ...args);
const wtGit = (...args: string[]) => gitIn(worktree, ...args);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "save-uncommitted-"));
	repo = join(root, "repo");
	worktree = join(root, "wt");
	mkdirSync(repo);
	git("init", "-q", "-b", "main");
	git("config", "user.name", "Test");
	git("config", "user.email", "test@example.com");
	writeFileSync(join(repo, ".gitignore"), "ignored.txt\n");
	writeFileSync(join(repo, "tracked.txt"), "one\n");
	git("add", ".");
	git("commit", "-q", "-m", "init");
	git("worktree", "add", "-q", "-b", "feature", worktree);
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

test("saves edited and untracked files to a repo ref and leaves the worktree as it was", async () => {
	writeFileSync(join(worktree, "tracked.txt"), "two\n");
	writeFileSync(join(worktree, "new.txt"), "new\n");
	writeFileSync(join(worktree, "ignored.txt"), "secret\n");
	const statusBefore = wtGit("status", "--porcelain");
	const ref = archivedChangesRef("ws-1");

	const saved = await saveUncommittedChanges({
		worktreePath: worktree,
		gitEnv,
		ref,
		message: "snapshot",
	});

	expect(saved?.commit).toBe(git("rev-parse", ref));
	expect(git("rev-parse", `${ref}^`)).toBe(git("rev-parse", "feature"));
	expect(git("show", `${ref}:tracked.txt`)).toBe("two");
	expect(git("show", `${ref}:new.txt`)).toBe("new");
	expect(git("ls-tree", "--name-only", ref)).not.toContain("ignored.txt");
	expect(wtGit("status", "--porcelain")).toBe(statusBefore);
	expect(wtGit("rev-parse", "--abbrev-ref", "HEAD")).toBe("feature");
});

test("saves nothing for a clean worktree", async () => {
	const ref = archivedChangesRef("ws-1");
	expect(
		await saveUncommittedChanges({
			worktreePath: worktree,
			gitEnv,
			ref,
			message: "snapshot",
		}),
	).toBeNull();
	expect(git("for-each-ref", ref)).toBe("");
});

test("saves an edit to a file marked assume-unchanged", async () => {
	wtGit("update-index", "--assume-unchanged", "tracked.txt");
	writeFileSync(join(worktree, "tracked.txt"), "hidden edit\n");
	const ref = archivedChangesRef("ws-1");

	await saveUncommittedChanges({
		worktreePath: worktree,
		gitEnv,
		ref,
		message: "snapshot",
	});

	expect(git("show", `${ref}:tracked.txt`)).toBe("hidden edit");
});

test("refuses a worktree holding a nested repository", async () => {
	const nested = join(worktree, "nested");
	mkdirSync(nested);
	gitIn(nested, "init", "-q");
	writeFileSync(join(nested, "file.txt"), "nested\n");
	gitIn(nested, "add", ".");
	gitIn(
		nested,
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.com",
		"commit",
		"-q",
		"-m",
		"nested",
	);
	const ref = archivedChangesRef("ws-1");

	await expect(
		saveUncommittedChanges({
			worktreePath: worktree,
			gitEnv,
			ref,
			message: "snapshot",
		}),
	).rejects.toMatchObject({ code: "NESTED_REPOSITORY" });
	expect(git("for-each-ref", ref)).toBe("");
});

test("saves a repo with no commits and no git identity", async () => {
	const bare = join(root, "fresh");
	mkdirSync(bare);
	gitIn(bare, "init", "-q");
	writeFileSync(join(bare, "new.txt"), "new\n");
	const home = join(root, "home");
	mkdirSync(home);
	const ref = archivedChangesRef("ws-2");

	const saved = await saveUncommittedChanges({
		worktreePath: bare,
		gitEnv: {
			PATH: process.env.PATH ?? "",
			HOME: home,
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_CONFIG_GLOBAL: join(home, "gitconfig"),
		},
		ref,
		message: "snapshot",
	});

	expect(saved?.commit).toBe(gitIn(bare, "rev-parse", ref));
	expect(gitIn(bare, "show", `${ref}:new.txt`)).toBe("new");
});

test("keeps staged content that the disk no longer has", async () => {
	writeFileSync(join(worktree, "staged.txt"), "staged\n");
	wtGit("add", "staged.txt");
	rmSync(join(worktree, "staged.txt"));
	const ref = archivedChangesRef("ws-1");

	await saveUncommittedChanges({
		worktreePath: worktree,
		gitEnv,
		ref,
		message: "snapshot",
	});

	expect(git("show", `${ref}^2:staged.txt`)).toBe("staged");
	expect(git("ls-tree", "--name-only", ref)).not.toContain("staged.txt");
});

test("saves an edited skip-worktree file and keeps an absent one", async () => {
	writeFileSync(join(worktree, "other.txt"), "other\n");
	wtGit("add", "other.txt");
	wtGit(
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.com",
		"commit",
		"-q",
		"-m",
		"other",
	);
	wtGit("update-index", "--skip-worktree", "tracked.txt", "other.txt");
	writeFileSync(join(worktree, "tracked.txt"), "edited\n");
	rmSync(join(worktree, "other.txt"));
	const ref = archivedChangesRef("ws-1");

	await saveUncommittedChanges({
		worktreePath: worktree,
		gitEnv,
		ref,
		message: "snapshot",
	});

	expect(git("show", `${ref}:tracked.txt`)).toBe("edited");
	expect(git("show", `${ref}:other.txt`)).toBe("other");
});

test("saves a detached HEAD even when nothing else changed", async () => {
	wtGit("checkout", "-q", "--detach");
	wtGit(
		"-c",
		"user.name=Test",
		"-c",
		"user.email=test@example.com",
		"commit",
		"-q",
		"--allow-empty",
		"-m",
		"detached work",
	);
	const ref = archivedChangesRef("ws-1");

	const saved = await saveUncommittedChanges({
		worktreePath: worktree,
		gitEnv,
		ref,
		message: "snapshot",
	});

	expect(saved?.commit).toBe(wtGit("rev-parse", "HEAD"));
	expect(git("rev-parse", ref)).toBe(saved?.commit ?? "");
});

test("refuses a nested repository inside an ignored folder", async () => {
	writeFileSync(join(worktree, ".gitignore"), "ignored.txt\nvendor/\n");
	mkdirSync(join(worktree, "vendor", "lib"), { recursive: true });
	gitIn(join(worktree, "vendor", "lib"), "init", "-q");

	await expect(
		saveUncommittedChanges({
			worktreePath: worktree,
			gitEnv,
			ref: archivedChangesRef("ws-1"),
			message: "snapshot",
		}),
	).rejects.toThrow(/nested repository/);
});

test("refuses an ignored folder it cannot read", async () => {
	writeFileSync(join(worktree, ".gitignore"), "ignored.txt\nlocked/\n");
	const locked = join(worktree, "locked");
	mkdirSync(locked);
	chmodSync(locked, 0o300);
	try {
		await expect(
			saveUncommittedChanges({
				worktreePath: worktree,
				gitEnv,
				ref: archivedChangesRef("ws-1"),
				message: "snapshot",
			}),
		).rejects.toThrow();
	} finally {
		chmodSync(locked, 0o700);
	}
});

test("refuses a submodule whose folder was removed", async () => {
	const head = wtGit("rev-parse", "HEAD");
	wtGit("update-index", "--add", "--cacheinfo", `160000,${head},sub`);
	writeFileSync(join(worktree, "edit.txt"), "edit\n");

	await expect(
		saveUncommittedChanges({
			worktreePath: worktree,
			gitEnv,
			ref: archivedChangesRef("ws-1"),
			message: "snapshot",
		}),
	).rejects.toThrow(/nested repository/);
});

test("keeps the saved snapshot when the index copy fails", async () => {
	wtGit("checkout", "-q", "--detach");
	writeFileSync(join(worktree, "staged.txt"), "staged\n");
	wtGit("add", "staged.txt");
	const ref = archivedChangesRef("ws-1");
	const first = await saveUncommittedChanges({
		worktreePath: worktree,
		gitEnv,
		ref,
		message: "snapshot",
	});

	await expect(
		saveUncommittedChanges({
			worktreePath: worktree,
			gitEnv,
			ref,
			message: "snapshot",
			copyIndex: () =>
				Promise.reject(
					Object.assign(new Error("permission denied"), { code: "EACCES" }),
				),
		}),
	).rejects.toThrow("permission denied");

	expect(git("rev-parse", ref)).toBe(first?.commit as string);
	expect(git("show", `${ref}:staged.txt`)).toBe("staged");
});
