import { expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workspaces } from "../../src/db/schema";
import { repairWorktreePathCase } from "../../src/runtime/repair-worktree-path-case";
import { createTestDb } from "../../src/trpc/router/pull-requests/shared/test-db";
import {
	findLiveWorkspaceAtPath,
	getLocalWorkspace,
	getWorkspaceTags,
	updateLocalWorkspace,
} from "../../src/workspaces/local-workspace-store";
import { createTestHost } from "../helpers/createTestHost";
import { createFeatureWorktreeScenario } from "../helpers/scenarios";
import { seedProject, seedWorkspace } from "../helpers/seed";

test("finds a live owner through a different parent symlink before cleanup", () => {
	const db = createTestDb();
	const root = realpathSync.native(
		mkdtempSync(join(tmpdir(), "worktree-owner-")),
	);
	try {
		const checkout = join(root, "trees", "topic");
		const other = join(root, "trees", "other");
		mkdirSync(checkout, { recursive: true });
		mkdirSync(other);
		symlinkSync(join(root, "trees"), join(root, "shortcut"), "junction");
		const alias = join(root, "shortcut", "topic");
		db.insert(workspaces)
			.values({ id: "owner", worktreePath: alias, branch: "topic" })
			.run();

		expect(findLiveWorkspaceAtPath(db, checkout)?.id).toBe("owner");
		expect(findLiveWorkspaceAtPath(db, other)).toBeUndefined();
	} finally {
		db.$client.close();
		rmSync(root, { recursive: true, force: true });
	}
});

test("repairs only case differences in saved worktree paths", async () => {
	const host = await createTestHost();
	const root = realpathSync.native(
		mkdtempSync(join(tmpdir(), "worktree-case-")),
	);
	try {
		const { id: projectId } = seedProject(host, { repoPath: root });
		const saved = join(root, "Myapp", "feat");
		mkdirSync(join(root, "myapp", "feat"), { recursive: true });
		mkdirSync(saved, { recursive: true });
		const aliasParent = existsSync(join(root, "MYAPP"))
			? join(root, "alias")
			: join(root, "MYAPP");
		symlinkSync(join(root, "Myapp"), aliasParent);
		const alias = join(aliasParent, "feat");
		const target = join(root, "myapp", "linked");
		mkdirSync(target);
		const leaf = existsSync(join(root, "Myapp", "linked"))
			? join(root, "Myapp", "link")
			: join(root, "Myapp", "linked");
		symlinkSync(target, leaf);
		const missing = join(root, "Myapp", "gone");
		for (const [id, worktreePath] of Object.entries({
			saved,
			alias,
			leaf,
			missing,
		})) {
			seedWorkspace(host, { id, projectId, worktreePath, branch: id });
		}

		const otherCase = join(root, "myapp", "feat");
		const sameFolder =
			realpathSync.native(saved) === realpathSync.native(otherCase);
		expect(findLiveWorkspaceAtPath(host.db, otherCase)?.id).toBe(
			sameFolder ? "saved" : undefined,
		);

		await repairWorktreePathCase(host);
		expect(findLiveWorkspaceAtPath(host.db, saved)?.id).toBe("saved");

		expect(getLocalWorkspace(host.db, "saved")?.worktreePath).toBe(
			realpathSync.native(saved),
		);
		expect(getLocalWorkspace(host.db, "alias")?.worktreePath).toBe(alias);
		expect(getLocalWorkspace(host.db, "leaf")?.worktreePath).toBe(leaf);
		expect(getLocalWorkspace(host.db, "missing")?.worktreePath).toBe(missing);
	} finally {
		await host.dispose();
		rmSync(root, { recursive: true, force: true });
	}
});

test("reopening a worktree after a case change preserves its workspace and tags", async () => {
	const scenario = await createFeatureWorktreeScenario();
	const { host, projectId, featureWorkspaceId, worktreePath, branch } =
		scenario;
	try {
		updateLocalWorkspace(host, featureWorkspaceId, { tags: ["keep"] });
		const renamed = worktreePath.replace("feature-cleanup", "Feature-cleanup");
		if (existsSync(renamed)) renameSync(worktreePath, renamed);
		const result = await host.trpc.workspaces.create.mutate({
			projectId,
			branch,
			worktreePath,
		});
		expect(result.alreadyExists).toBe(true);
		expect(result.workspace.id).toBe(featureWorkspaceId);
		expect(getWorkspaceTags(host.db, featureWorkspaceId, null)).toEqual([
			"keep",
		]);
		expect(getLocalWorkspace(host.db, featureWorkspaceId)?.worktreePath).toBe(
			realpathSync.native(worktreePath),
		);
	} finally {
		await scenario.dispose();
	}
});
