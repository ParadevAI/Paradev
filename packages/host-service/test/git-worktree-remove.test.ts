import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, lstatSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gitWorktreeRemoveTask } from "../src/workers/tasks/git";
import { createGitFixture, type GitFixture } from "./helpers/git-fixture";

let repo: GitFixture;
let worktreePath: string;
beforeEach(async () => {
	repo = await createGitFixture();
	worktreePath = join(repo.repoPath, "worktree");
	await repo.git.raw(["worktree", "add", "-b", "topic", worktreePath]);
});
afterEach(() => repo.dispose());

test("refuses a symlink to another registered worktree before invoking Git", async () => {
	const link = join(repo.repoPath, "link");
	symlinkSync(worktreePath, link, "junction");
	await expect(
		gitWorktreeRemoveTask.handler({
			repoPath: repo.repoPath,
			worktreePath: link,
			gitEnv: {},
		}),
	).rejects.toThrow("symbolic link");
	expect(lstatSync(link).isSymbolicLink()).toBe(true);
	expect(existsSync(join(worktreePath, "README.md"))).toBe(true);
	expect(await repo.git.raw(["worktree", "list", "--porcelain"])).toContain(
		worktreePath,
	);
});

test("project purge leaves the dirty worktree registered when Git refuses", async () => {
	const file = join(worktreePath, "edit");
	writeFileSync(file, "keep");
	const result = await gitWorktreeRemoveTask.handler({
		repoPath: repo.repoPath,
		worktreePath,
		gitEnv: {},
		force: false,
	});
	expect(result.stillRegistered).toBe(true);
	expect(result.removeError).toBeTruthy();
	expect(existsSync(file)).toBe(true);
});
