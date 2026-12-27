import { expect, test } from "bun:test";
import { join } from "node:path";
import {
	gitDeleteBranchTask,
	gitWorktreeRemoveTask,
} from "../src/workers/tasks/git";
import { createGitFixture } from "./helpers/git-fixture";

test("keeps a branch moved after its worktree was removed", async () => {
	const repo = await createGitFixture();
	try {
		const { git, repoPath } = repo;
		const branch = "feature";
		const worktreePath = join(repoPath, "worktree");
		await git.raw(["worktree", "add", "-b", branch, worktreePath]);
		const expectedHead = (await git.revparse(["HEAD"])).trim();
		const removed = await gitWorktreeRemoveTask.handler({
			repoPath,
			worktreePath,
			expectedBranch: branch,
			gitEnv: {},
		});
		expect(removed.branchHead).toBe(expectedHead);
		const replacement = await repo.commit("new tip");
		await git.raw(["branch", "-f", branch, replacement]);
		await expect(
			gitDeleteBranchTask.handler({
				repoPath,
				branch,
				expectedHead,
				gitEnv: {},
			}),
		).rejects.toThrow("branch moved");
		expect((await git.revparse([branch])).trim()).toBe(replacement);
	} finally {
		repo.dispose();
	}
});
