import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { simpleGit } from "simple-git";
import { gitPushSnapshotTask, gitSnapshotRemoteTask } from "./git.ts";

const NO_GLOBAL_CONFIG = {
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
};

describe("gitPushSnapshotTask", () => {
	let root: string;
	let remotePath: string;
	let repoPath: string;

	beforeEach(async () => {
		root = mkdtempSync(join(tmpdir(), "push-snapshot-"));
		remotePath = join(root, "remote.git");
		repoPath = join(root, "repo");
		await simpleGit().init(["--bare", remotePath]);
		await simpleGit().clone(remotePath, repoPath);
		const git = simpleGit(repoPath);
		await git.raw(["config", "user.email", "test@example.com"]);
		await git.raw(["config", "user.name", "test"]);
		await git.raw(["config", "commit.gpgsign", "false"]);
		await writeFile(join(repoPath, "tracked.txt"), "committed\n");
		await git.add("tracked.txt");
		await git.commit("initial");
	});

	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	const snapshot = () =>
		gitPushSnapshotTask.handler({
			worktreePath: repoPath,
			remote: "origin",
			branch: "snapshot",
			gitEnv: NO_GLOBAL_CONFIG,
		});

	test("keeps ignored index decisions without changing the source index", async () => {
		const git = simpleGit(repoPath);
		await writeFile(join(repoPath, ".gitignore"), "*.txt\n");
		await git.raw(["rm", "--cached", "tracked.txt"]);
		await writeFile(join(repoPath, "tracked.txt"), "private\n");
		await writeFile(join(repoPath, "included.txt"), "public\n");
		await git.raw(["add", "-f", "included.txt"]);
		const index = await git.raw(["ls-files", "--stage"]);
		const { commit } = await snapshot();
		const remote = simpleGit(remotePath);
		expect(
			(await remote.raw(["ls-tree", "--name-only", commit])).trim().split("\n"),
		).toEqual([".gitignore", "included.txt"]);
		expect(await git.raw(["ls-files", "--stage"])).toBe(index);
	});
	test("refuses a file with different staged and working versions", async () => {
		const git = simpleGit(repoPath);
		await writeFile(join(repoPath, "tracked.txt"), "staged");
		await git.add("tracked.txt");
		await writeFile(join(repoPath, "tracked.txt"), "working");
		await expect(snapshot()).rejects.toThrow("both staged and unstaged");
		expect(await git.show([":tracked.txt"])).toBe("staged");
	});
	test("refuses an unfinished merge", async () => {
		await writeFile(join(repoPath, ".git", "MERGE_HEAD"), "pending");
		await expect(snapshot()).rejects.toThrow("Finish the Git operation");
	});
	test("refuses new environment files", async () => {
		await writeFile(join(repoPath, ".env.local"), "EXAMPLE=example");
		await expect(snapshot()).rejects.toThrow("environment file");
	});
	test.each([
		"--assume-unchanged",
		"--skip-worktree",
	])("does not silently omit edits hidden by %s", async (flag) => {
		const git = simpleGit(repoPath);
		await git.raw(["update-index", flag, "tracked.txt"]);
		await writeFile(join(repoPath, "tracked.txt"), "hidden change");
		await expect(snapshot()).rejects.toThrow("index flags");
		expect(await simpleGit(remotePath).raw(["for-each-ref"])).toBe("");
	});

	test("pushes through the validated remote without applying URL rewrites twice", async () => {
		const git = simpleGit(repoPath);
		await git.raw(["remote", "set-url", "origin", "snapshot-alias"]);
		await appendFile(
			join(repoPath, ".git", "config"),
			`\n[url "${remotePath}"]\n insteadOf = snapshot-alias\n[url "${join(root, "wrong.git")}"]\n insteadOf = ${remotePath}\n`,
		);
		expect(
			(await git.raw(["remote", "get-url", "--push", "origin"])).trim(),
		).toBe(remotePath);
		const { commit } = await snapshot();
		expect((await simpleGit(remotePath).revparse(["snapshot"])).trim()).toBe(
			commit,
		);
	});

	test("refuses multiple push URLs before publishing", async () => {
		const git = simpleGit(repoPath);
		for (const url of [remotePath, join(root, "second")])
			await git.raw(["remote", "set-url", "--add", "--push", "origin", url]);
		await expect(snapshot()).rejects.toThrow("exactly one push URL");
		expect(await simpleGit(remotePath).raw(["for-each-ref"])).toBe("");
	});

	test("finds the remote and the URL it pushes to", async () => {
		await simpleGit(repoPath).raw([
			"remote",
			"set-url",
			"--push",
			"origin",
			"git@github.com:org/push.git",
		]);
		expect(
			await gitSnapshotRemoteTask.handler({
				worktreePath: repoPath,
				gitEnv: {},
			}),
		).toEqual({
			remote: "origin",
			pushUrls: ["git@github.com:org/push.git"],
			repositories: [expect.objectContaining({ name: "push" })],
		});
	});

	test("uses the first remote when there is no origin, with every push URL", async () => {
		const git = simpleGit(repoPath);
		await git.raw(["remote", "rename", "origin", "upstream"]);
		await git.raw([
			"remote",
			"set-url",
			"--add",
			"--push",
			"upstream",
			"https://github.com/org/a.git",
		]);
		await git.raw([
			"remote",
			"set-url",
			"--add",
			"--push",
			"upstream",
			"b.git",
		]);
		expect(
			await gitSnapshotRemoteTask.handler({
				worktreePath: repoPath,
				gitEnv: {},
			}),
		).toEqual({
			remote: "upstream",
			pushUrls: ["https://github.com/org/a.git", "b.git"],
			repositories: [expect.objectContaining({ name: "a" }), null],
		});
	});

	test("finds no remote in a repository without one", async () => {
		await simpleGit(repoPath).raw(["remote", "remove", "origin"]);
		expect(
			await gitSnapshotRemoteTask.handler({
				worktreePath: repoPath,
				gitEnv: {},
			}),
		).toBeNull();
	});

	test("pushes uncommitted and untracked work without changing the worktree", async () => {
		const git = simpleGit(repoPath);
		const head = (await git.revparse(["HEAD"])).trim();
		await writeFile(join(repoPath, "tracked.txt"), "edited\n");
		await writeFile(join(repoPath, "new.txt"), "untracked\n");
		const statusBefore = await git.raw(["status", "--porcelain"]);

		const { commit } = await gitPushSnapshotTask.handler({
			worktreePath: repoPath,
			remote: "origin",
			branch: "superset/teleport-test",
			gitEnv: {},
		});

		expect((await git.revparse(["HEAD"])).trim()).toBe(head);
		expect(await git.raw(["status", "--porcelain"])).toBe(statusBefore);
		expect(await readFile(join(repoPath, "tracked.txt"), "utf8")).toBe(
			"edited\n",
		);
		const remote = simpleGit(remotePath);
		expect(
			(await remote.revparse(["refs/heads/superset/teleport-test"])).trim(),
		).toBe(commit);
		expect(await remote.show([`${commit}:tracked.txt`])).toBe("edited\n");
		expect(await remote.show([`${commit}:new.txt`])).toBe("untracked\n");
		expect((await remote.raw(["rev-parse", `${commit}^`])).trim()).toBe(head);
	});

	test("refuses to push if the checked alias URL changed during preparation", async () => {
		await expect(
			gitPushSnapshotTask.handler({
				worktreePath: repoPath,
				remote: "origin",
				aliasUrl: "git@work:org/repo.git",
				branch: "superset/moved",
				gitEnv: {},
			}),
		).rejects.toThrow("Snapshot push URL changed");
	});
	test("pushes HEAD itself when nothing changed", async () => {
		const head = (await simpleGit(repoPath).revparse(["HEAD"])).trim();
		const { commit } = await gitPushSnapshotTask.handler({
			worktreePath: repoPath,
			remote: "origin",
			branch: "superset/teleport-clean",
			gitEnv: {},
		});
		expect(commit).toBe(head);
		expect(
			(
				await simpleGit(remotePath).revparse([
					"refs/heads/superset/teleport-clean",
				])
			).trim(),
		).toBe(head);
	});

	test("commits the snapshot when git has no identity for the user", async () => {
		const git = simpleGit(repoPath);
		await git.raw(["config", "--unset", "user.email"]);
		await git.raw(["config", "--unset", "user.name"]);
		await git.raw(["config", "user.useConfigOnly", "true"]);
		await writeFile(join(repoPath, "tracked.txt"), "edited\n");

		const { commit } = await gitPushSnapshotTask.handler({
			worktreePath: repoPath,
			remote: "origin",
			branch: "superset/teleport-anon",
			gitEnv: NO_GLOBAL_CONFIG,
		});
		const remote = simpleGit(remotePath);
		expect(await remote.show([`${commit}:tracked.txt`])).toBe("edited\n");
		expect(
			(await remote.raw(["log", "-1", "--format=%an <%ae>", commit])).trim(),
		).toBe("Paradev <teleport@superset.sh>");
	});
});
