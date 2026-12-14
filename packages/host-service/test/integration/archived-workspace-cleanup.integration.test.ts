import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { projects, workspaces } from "../../src/db/schema";
import {
	runArchivedWorkspaceCleanup,
	selectExpiredArchivedWorkspaces,
} from "../../src/runtime/archived-workspace-cleanup";
import type { HostServiceContext } from "../../src/types";
import { type BasicScenario, createBasicScenario } from "../helpers/scenarios";
import { seedProject, seedWorkspace } from "../helpers/seed";

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

describe("selectExpiredArchivedWorkspaces", () => {
	const rows = [
		{ id: "old", archivedAt: NOW - 31 * DAY_MS },
		{ id: "edge", archivedAt: NOW - 30 * DAY_MS },
		{ id: "new", archivedAt: NOW - 29 * DAY_MS },
	];

	test("keeps everything when retention is off", () => {
		expect(selectExpiredArchivedWorkspaces(rows, null, NOW)).toEqual([]);
	});

	test("picks rows archived at least the retention ago", () => {
		expect(
			selectExpiredArchivedWorkspaces(rows, 30, NOW).map((row) => row.id),
		).toEqual(["old", "edge"]);
	});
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

	async function run(unsaved: string[] = []): Promise<string[]> {
		const destroyed: string[] = [];
		await runArchivedWorkspaceCleanup(
			{ db: scenario.host.db } as unknown as HostServiceContext,
			{
				now: NOW,
				isSafeToDelete: async (_ctx, id) => !unsaved.includes(id),
				destroy: async (_ctx, input) => {
					destroyed.push(input.workspaceId);
					expect(input).toMatchObject({
						force: false,
						deleteBranch: false,
						keepUnsavedWork: true,
					});
					return undefined as never;
				},
			},
		);
		return destroyed;
	}

	test("deletes only expired user archives, using the host setting", async () => {
		const expired = seedArchived("expired", NOW - 10 * DAY_MS, "user");
		seedArchived("recent", NOW - DAY_MS, "user");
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
			NOW - 10 * DAY_MS,
			"user",
			deletedProjectId,
		);

		expect(
			await scenario.host.trpc.settings.archivedWorkspaceCleanup.get.query(),
		).toEqual({ retentionDays: 30 });
		expect(await run()).toEqual([]);

		await scenario.host.trpc.settings.archivedWorkspaceCleanup.set.mutate({
			retentionDays: 7,
		});
		expect(
			await scenario.host.trpc.settings.archivedWorkspaceCleanup.get.query(),
		).toEqual({ retentionDays: 7 });
		expect(await run()).toEqual([expired]);
		expect(await run([expired])).toEqual([]);

		await scenario.host.trpc.settings.archivedWorkspaceCleanup.set.mutate({
			retentionDays: null,
		});
		expect(await run()).toEqual([]);
	});
});
