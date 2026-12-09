import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createUserSimpleGit } from "../../git/simple-git";
import type { SimpleGit } from "simple-git";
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
			provider: "github",
			host: undefined,
			owner: "org",
			name: "repo",
			branch: "upstream",
		});
		await git.raw([
			"config",
			"url.git@github.com:fork/.insteadOf",
			"github.com:org/",
		]);
		expect((await readWorkspaceRefs(git)).upstream?.owner).toBe("fork");
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

describe("readWorkspaceRefs", () => {
	test("reads a self-hosted GitLab upstream from the push ref", async () => {
		const git = {
			raw: async (args: string[]) => {
				if (args[0] === "symbolic-ref") return "feature/self-hosted\n";
				if (args[0] === "rev-parse") {
					return "origin/feature/self-hosted\n";
				}
				throw new Error(`unexpected git raw: ${args.join(" ")}`);
			},
			revparse: async () => "head-sha\n",
			remote: async () => "git@gitlab.example.com:acme/example.git\n",
		} as unknown as SimpleGit;

		await expect(readWorkspaceRefs(git)).resolves.toEqual({
			branch: "feature/self-hosted",
			headSha: "head-sha",
			upstream: {
				provider: "gitlab",
				host: "gitlab.example.com",
				owner: "acme",
				name: "example",
				branch: "feature/self-hosted",
			},
		});
	});
});
