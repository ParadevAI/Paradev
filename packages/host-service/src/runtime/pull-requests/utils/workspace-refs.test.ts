import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUserSimpleGit } from "../../git/simple-git";
import { readWorkspaceRefs } from "./workspace-refs";

test("accepts a direct SCP URL with no user in branch.remote", async () => {
	const dir = await mkdtemp(join(tmpdir(), "direct-upstream-"));
	try {
		const git = createUserSimpleGit(dir, {
			env: { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" },
		});
		await git.init(["--initial-branch=feature"]);
		await git.raw([
			"-c",
			"user.email=test@example.com",
			"-c",
			"user.name=test",
			"commit",
			"--allow-empty",
			"-m",
			"seed",
		]);
		await git.raw([
			"config",
			"branch.feature.remote",
			"github.com:org/repo.git",
		]);
		await git.raw(["config", "branch.feature.merge", "refs/heads/upstream"]);
		expect((await readWorkspaceRefs(git)).upstream).toEqual({
			owner: "org",
			name: "repo",
			branch: "upstream",
		});
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
