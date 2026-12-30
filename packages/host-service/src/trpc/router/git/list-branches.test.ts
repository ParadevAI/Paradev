import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type SimpleGit, simpleGit } from "simple-git";
import { projects, workspaces } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { createTestDb } from "../pull-requests/shared/test-db";
import { gitRouter } from "./git";

const IDENTITY = [
	"-c",
	"user.name=test",
	"-c",
	"user.email=test@example.com",
	"-c",
	"commit.gpgsign=false",
];

let root: string;

async function commit(git: SimpleGit, message: string) {
	await git.raw([...IDENTITY, "commit", "--allow-empty", "-m", message]);
}

async function commitFile(git: SimpleGit, repo: string, name: string) {
	writeFileSync(join(repo, `${name}.txt`), name);
	await git.add(`${name}.txt`);
	await commit(git, name);
}

async function cloneSource(remoteName: string) {
	const source = join(root, "source");
	await simpleGit(root).raw(["init", "--initial-branch=main", source]);
	const sourceGit = simpleGit(source);
	await commit(sourceGit, "init");
	await sourceGit.raw(["branch", "release"]);

	const repo = join(root, "clone");
	await simpleGit(root).clone(source, repo, ["--origin", remoteName]);
	return { source, repo, git: simpleGit(repo) };
}

function createCaller(repo: string, remoteName: string) {
	const db = createTestDb();
	db.insert(projects)
		.values({ id: "project", repoPath: repo, remoteName })
		.run();
	db.insert(workspaces)
		.values({
			id: "ws",
			projectId: "project",
			worktreePath: repo,
			branch: "feature",
			createdAt: 1,
			updatedAt: 1,
			lastActivityAt: 1,
		})
		.run();
	return gitRouter.createCaller({
		isAuthenticated: true,
		db,
		git: async (path: string) => simpleGit(path),
		credentials: { getCredentials: async () => ({ env: process.env }) },
	} as unknown as HostServiceContext);
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "git-list-branches-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

test.each([
	"origin",
	"github",
	"team/repo",
])("a branch only on %s is listed by its short name and works as the base", async (remoteName) => {
	const { repo, git } = await cloneSource(remoteName);
	await git.raw(["switch", "-c", "feature"]);
	await commit(git, "work");
	const caller = createCaller(repo, remoteName);

	expect(await caller.listBranches({ workspaceId: "ws" })).toEqual({
		branches: [
			{ name: "feature", isHead: true },
			{ name: "main", isHead: false },
		],
	});
	expect(
		await caller.listBranches({ workspaceId: "ws", includeRemote: true }),
	).toEqual({
		branches: [
			{ name: "feature", isHead: true },
			{ name: "main", isHead: false },
			{ name: "release", isHead: false },
		],
	});

	await caller.setBaseBranch({ workspaceId: "ws", baseBranch: "release" });
	const { commits } = await caller.listCommits({
		workspaceId: "ws",
		baseBranch: "release",
	});
	expect(commits.map((entry) => entry.message)).toEqual(["work"]);
});

test("the base resolves on the project's remote when origin also has it", async () => {
	const { source, repo, git } = await cloneSource("origin");
	const upstream = join(root, "upstream");
	await simpleGit(root).clone(source, upstream, ["--branch", "release"]);
	await commitFile(simpleGit(upstream), upstream, "released");
	await git.raw(["remote", "add", "upstream", upstream]);
	await git.raw(["fetch", "upstream"]);
	await git.raw(["switch", "-c", "feature", "--no-track", "upstream/release"]);
	await commitFile(git, repo, "work");
	const caller = createCaller(repo, "upstream");
	const input = { workspaceId: "ws", baseBranch: "release" };

	await caller.setBaseBranch(input);
	const { commits } = await caller.listCommits(input);
	expect(commits.map((entry) => entry.message)).toEqual(["work"]);
	const { patch } = await caller.getDiffPatch({
		...input,
		category: "against-base",
	});
	expect(patch).toContain("work.txt");
	expect(patch).not.toContain("released.txt");
});
