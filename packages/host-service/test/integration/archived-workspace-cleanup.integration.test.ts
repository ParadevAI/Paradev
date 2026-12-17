import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { hostSettings, projects, workspaces } from "../../src/db/schema";
import {
	runArchivedWorkspaceCleanup,
	selectExpiredArchivedWorkspaces,
} from "../../src/runtime/archived-workspace-cleanup";
import type { HostServiceContext } from "../../src/types";
import { type BasicScenario, createBasicScenario } from "../helpers/scenarios";
import { seedProject, seedWorkspace } from "../helpers/seed";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

test("selectExpiredArchivedWorkspaces picks rows archived 3 or more days ago by default", () => {
	const rows = [
		{ id: "old", archivedAt: NOW - 4 * DAY_MS },
		{ id: "edge", archivedAt: NOW - 3 * DAY_MS },
		{ id: "new", archivedAt: NOW - 2 * DAY_MS },
	];
	expect(
		selectExpiredArchivedWorkspaces(rows, NOW).map((row) => row.id),
	).toEqual(["old", "edge"]);
});

test("with a retention of 0 days it still waits out the archive's undo window", () => {
	const rows = [
		{ id: "stopped", archivedAt: NOW - 61_000 },
		{ id: "undo-window", archivedAt: NOW - 10_000 },
	];
	expect(
		selectExpiredArchivedWorkspaces(rows, NOW, 0).map((row) => row.id),
	).toEqual(["stopped"]);
});

describe("runArchivedWorkspaceCleanup", () => {
	let scenario: BasicScenario;

	beforeEach(async () => {
		scenario = await createBasicScenario();
	});

	afterEach(async () => {
		await scenario?.dispose();
	});

	function seedArchived(
		branch: string,
		archivedAt: number,
		archiveReason: "user" | "deleted",
		projectId = scenario.projectId,
	): string {
		const { id } = seedWorkspace(scenario.host, {
			projectId,
			worktreePath: `/wt/${branch}`,
			branch,
		});
		scenario.host.db
			.update(workspaces)
			.set({ archivedAt, archiveReason })
			.where(eq(workspaces.id, id))
			.run();
		return id;
	}

	async function run(kept: string[] = []): Promise<string[]> {
		const inputs: { workspaceId: string }[] = [];
		await runArchivedWorkspaceCleanup(
			{ db: scenario.host.db } as unknown as HostServiceContext,
			{
				now: NOW,
				prepare: async (_ctx, id) => !kept.includes(id),
				destroy: async (_ctx, input) => {
					inputs.push(input);
					return undefined as never;
				},
			},
		);
		for (const input of inputs) {
			expect(input).toMatchObject({
				force: false,
				deleteBranch: false,
				keepUnsavedWork: true,
			});
		}
		return inputs.map((input) => input.workspaceId);
	}

	test("deletes only expired user archives", async () => {
		const expired = seedArchived("expired", NOW - 20 * DAY_MS, "user");
		seedArchived("recent", NOW - 2 * DAY_MS, "user");
		seedArchived("tombstone", NOW - 100 * DAY_MS, "deleted");
		const { id: deletedProjectId } = seedProject(scenario.host, {
			repoPath: "/repos/gone",
		});
		scenario.host.db
			.update(projects)
			.set({ deletedAt: NOW - DAY_MS })
			.where(eq(projects.id, deletedProjectId))
			.run();
		seedArchived(
			"in-deleted-project",
			NOW - 20 * DAY_MS,
			"user",
			deletedProjectId,
		);

		expect(await run()).toEqual([expired]);
		expect(await run([expired])).toEqual([]);
	});

	test("keeps archives for the host's retention setting", async () => {
		const fiveDaysOld = seedArchived("five-days", NOW - 5 * DAY_MS, "user");
		scenario.host.db
			.insert(hostSettings)
			.values({ id: 1, archivedWorkspaceRetentionDays: 7 })
			.onConflictDoUpdate({
				target: hostSettings.id,
				set: { archivedWorkspaceRetentionDays: 7 },
			})
			.run();
		expect(await run()).toEqual([]);

		scenario.host.db
			.update(hostSettings)
			.set({ archivedWorkspaceRetentionDays: 3 })
			.run();
		expect(await run()).toEqual([fiveDaysOld]);
	});
});
