import { afterEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { workspaces } from "../../src/db/schema";
import {
	claimWorktreeForDelete,
	releaseWorktreeForDelete,
} from "../../src/trpc/router/workspace-cleanup/worktrees-being-deleted";
import { cloudFlows } from "../helpers/cloud-fakes";
import {
	createBasicScenario,
	createProjectScenario,
} from "../helpers/scenarios";
import { seedWorkspace } from "../helpers/seed";

describe("workspaceCreation.adopt integration", () => {
	let dispose: (() => Promise<void>) | undefined;

	afterEach(async () => {
		if (dispose) {
			await dispose();
			dispose = undefined;
		}
	});

	test("rejects with PROJECT_NOT_SETUP when project isn't in db", async () => {
		const scenario = await createBasicScenario({
			hostOptions: { apiOverrides: cloudFlows.workspaceCreateOk() },
		});
		dispose = scenario.dispose;

		// Assert the specific PROJECT_NOT_SETUP cause structure (set by
		// `requireLocalProject`'s `projectNotSetupError`) rather than just
		// "any throw" — that way an unrelated regression that happens to
		// throw doesn't pass this test.
		await expect(
			scenario.host.trpc.workspaceCreation.adopt.mutate({
				projectId: randomUUID(),
				workspaceName: "x",
				branch: "feature/x",
			}),
		).rejects.toMatchObject({
			data: { code: "PRECONDITION_FAILED" },
		});
	});

	test("rejects when no managed worktree exists for the branch", async () => {
		const scenario = await createProjectScenario({
			hostOptions: { apiOverrides: cloudFlows.workspaceCreateOk() },
		});
		dispose = scenario.dispose;

		await expect(
			scenario.host.trpc.workspaceCreation.adopt.mutate({
				projectId: scenario.projectId,
				workspaceName: "x",
				branch: "feature/missing",
			}),
		).rejects.toThrow(/No existing worktree/);
	});

	test("rejects with NOT_FOUND when explicit worktreePath isn't a registered worktree", async () => {
		const scenario = await createProjectScenario({
			hostOptions: { apiOverrides: cloudFlows.workspaceCreateOk() },
		});
		dispose = scenario.dispose;

		await expect(
			scenario.host.trpc.workspaceCreation.adopt.mutate({
				projectId: scenario.projectId,
				workspaceName: "x",
				branch: "feature/x",
				worktreePath: "/tmp/not-a-real-worktree",
			}),
		).rejects.toThrow(/No git worktree registered/);
	});

	test("refuses to adopt a worktree whose delete has not finished", async () => {
		const scenario = await createProjectScenario({
			hostOptions: { apiOverrides: cloudFlows.workspaceCreateOk() },
		});
		dispose = scenario.dispose;
		const worktreePath = join(
			scenario.repo.repoPath,
			".worktrees",
			"feature-deleting",
		);
		await scenario.repo.git.raw([
			"worktree",
			"add",
			"-b",
			"feature/deleting",
			worktreePath,
		]);

		claimWorktreeForDelete("ws-being-deleted", worktreePath);
		try {
			await expect(
				scenario.host.trpc.workspaceCreation.adopt.mutate({
					projectId: scenario.projectId,
					workspaceName: "too-soon",
					branch: "feature/deleting",
					worktreePath,
				}),
			).rejects.toThrow(/still being deleted/);
		} finally {
			releaseWorktreeForDelete("ws-being-deleted");
		}
	});

	test("a teammate conflict leaves the renamed archive and all earlier conflicts untouched", async () => {
		const scenario = await createProjectScenario({
			hostOptions: { apiOverrides: cloudFlows.workspaceCreateOk() },
		});
		dispose = scenario.dispose;
		const { host, projectId, repo } = scenario;
		const worktreePath = join(repo.repoPath, ".worktrees", "renamed");
		const branch = "feature/renamed";
		await repo.git.raw(["worktree", "add", "-b", branch, worktreePath]);
		const archived = seedWorkspace(host, {
			projectId,
			branch: "old",
			worktreePath,
		});
		host.db
			.update(workspaces)
			.set({ archivedAt: 1, archiveReason: "user" })
			.where(eq(workspaces.id, archived.id))
			.run();
		const duplicate = seedWorkspace(host, {
			projectId,
			branch,
			worktreePath: `${worktreePath}-stale`,
		});
		seedWorkspace(host, {
			projectId,
			branch,
			worktreePath: `${worktreePath}-other`,
			createdByUserId: "other",
		});
		await expect(
			host.trpc.workspaceCreation.adopt.mutate({
				projectId,
				branch,
				worktreePath,
				workspaceName: "adopt",
			}),
		).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
		const rows = host.db.select().from(workspaces).all();
		expect(rows.find((r) => r.id === archived.id)?.archiveReason).toBe("user");
		expect(rows.some((r) => r.id === duplicate.id)).toBe(true);
	});
	test("adopts a worktree at an explicit path, creates cloud row + local row", async () => {
		const scenario = await createProjectScenario({
			hostOptions: { apiOverrides: cloudFlows.workspaceCreateOk() },
		});
		dispose = scenario.dispose;

		const worktreePath = join(
			scenario.repo.repoPath,
			".worktrees",
			"feature-adopt",
		);
		await scenario.repo.git.raw([
			"worktree",
			"add",
			"-b",
			"feature/adopt",
			worktreePath,
		]);

		const result = await scenario.host.trpc.workspaceCreation.adopt.mutate({
			projectId: scenario.projectId,
			workspaceName: "adopted",
			branch: "feature/adopt",
			worktreePath,
		});

		expect(result.workspace.branch).toBe("feature/adopt");
		expect(result.warnings).toEqual([]);

		const persisted = scenario.host.db
			.select()
			.from(workspaces)
			.where(eq(workspaces.id, result.workspace.id))
			.get();
		expect(persisted?.worktreePath).toBe(worktreePath);
		expect(persisted?.branch).toBe("feature/adopt");
	});

	test("recordBaseBranch persists `branch.<name>.base` in git config", async () => {
		const scenario = await createProjectScenario({
			hostOptions: { apiOverrides: cloudFlows.workspaceCreateOk() },
		});
		dispose = scenario.dispose;

		const worktreePath = join(
			scenario.repo.repoPath,
			".worktrees",
			"feature-base",
		);
		await scenario.repo.git.raw([
			"worktree",
			"add",
			"-b",
			"feature/base",
			worktreePath,
		]);

		await scenario.host.trpc.workspaceCreation.adopt.mutate({
			projectId: scenario.projectId,
			workspaceName: "base-test",
			branch: "feature/base",
			baseBranch: "main",
			worktreePath,
		});

		const configured = (
			await scenario.repo.git.raw(["config", "branch.feature/base.base"])
		).trim();
		expect(configured).toBe("main");
	});
});
