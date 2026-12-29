import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import {
	hostSettings,
	projects,
	workspaceArchiveDefaults,
	workspaces,
} from "../../src/db/schema";
import {
	isArchivedWorkspaceCleanupDue,
	runArchivedWorkspaceCleanup,
	selectExpiredArchivedWorkspaces,
	storedValueToRetentionHours,
} from "../../src/runtime/archived-workspace-cleanup";
import { startArchivedWorkspaceStop } from "../../src/runtime/archived-workspace-stop/archived-workspace-stop";
import { archivedWorkspaceRetentionRouter } from "../../src/trpc/router/settings/archived-workspace-retention";
import type { HostServiceContext } from "../../src/types";
import {
	archiveLocalWorkspace,
	restoreLocalWorkspaceTombstone,
	tombstoneLocalWorkspace,
} from "../../src/workspaces/local-workspace-store";
import { type BasicScenario, createBasicScenario } from "../helpers/scenarios";
import { seedProject, seedWorkspace } from "../helpers/seed";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NOW = 1_800_000_000_000;

test("selectExpiredArchivedWorkspaces picks rows archived at least 1 day ago by default", () => {
	const rows = [
		{ id: "old", archivedAt: NOW - 4 * DAY_MS },
		{ id: "edge", archivedAt: NOW - DAY_MS },
		{ id: "new", archivedAt: NOW - DAY_MS + 1 },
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

test("a 1 hour or 1 day retention deletes at exactly its cutoff", () => {
	const rows = [
		{ id: "hour-edge", archivedAt: NOW - HOUR_MS },
		{ id: "hour-early", archivedAt: NOW - HOUR_MS + 1 },
		{ id: "day-edge", archivedAt: NOW - DAY_MS },
		{ id: "day-early", archivedAt: NOW - DAY_MS + 1 },
	];
	expect(
		selectExpiredArchivedWorkspaces(rows, NOW, 1).map((row) => row.id),
	).toEqual(["hour-edge", "day-edge", "day-early"]);
	expect(
		selectExpiredArchivedWorkspaces(rows, NOW, 24).map((row) => row.id),
	).toEqual(["day-edge"]);
});

test("reads the stored value: days, -1 for 1 hour, and the 1 day default for unknown values", () => {
	expect(storedValueToRetentionHours(null)).toBe(24);
	expect(storedValueToRetentionHours(0)).toBe(0);
	expect(storedValueToRetentionHours(-1)).toBe(1);
	expect(storedValueToRetentionHours(1)).toBe(24);
	expect(storedValueToRetentionHours(3)).toBe(72);
	expect(storedValueToRetentionHours(7)).toBe(168);
	expect(storedValueToRetentionHours(5)).toBe(24);
	expect(storedValueToRetentionHours(-2)).toBe(24);
});

test("a retention of an hour or less runs cleanup every tick, longer ones hourly", () => {
	const lastRunAt = NOW - 5 * 60 * 1000;
	expect(
		isArchivedWorkspaceCleanupDue({ now: NOW, lastRunAt, retentionHours: 1 }),
	).toBe(true);
	expect(
		isArchivedWorkspaceCleanupDue({ now: NOW, lastRunAt, retentionHours: 24 }),
	).toBe(false);
	expect(
		isArchivedWorkspaceCleanupDue({
			now: NOW,
			lastRunAt: NOW - HOUR_MS,
			retentionHours: 24,
		}),
	).toBe(true);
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

	async function run(kept: string[] = [], now = NOW): Promise<string[]> {
		const inputs: { workspaceId: string }[] = [];
		await runArchivedWorkspaceCleanup(
			{ db: scenario.host.db } as unknown as HostServiceContext,
			{
				now,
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
		seedArchived("recent", NOW - DAY_MS + 1, "user");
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

	test("an upgrade keeps the old deadline for existing archives until the user sets retention", async () => {
		const old = seedArchived("before", NOW - 36 * HOUR_MS, "user");
		const recent = seedArchived("after", NOW - 25 * HOUR_MS, "user");
		const db = scenario.host.db;
		db.insert(workspaceArchiveDefaults)
			.values({
				workspaceId: recent,
				archivedAt: NOW - 25 * HOUR_MS,
				retentionHours: 24,
			})
			.run();
		db.insert(workspaceArchiveDefaults)
			.values({
				workspaceId: old,
				archivedAt: NOW - 48 * HOUR_MS,
				retentionHours: 24,
			})
			.run();
		const caller = archivedWorkspaceRetentionRouter.createCaller({
			db,
			isAuthenticated: true,
		} as unknown as HostServiceContext);
		expect((await caller.get()).overrides).toEqual([
			{ id: old, archivedAt: NOW - 36 * HOUR_MS, hours: 72 },
		]);
		expect(await run()).toEqual([recent]);
		scenario.host.db
			.insert(hostSettings)
			.values({ id: 1, archivedWorkspaceRetentionDays: 1 })
			.onConflictDoUpdate({
				target: hostSettings.id,
				set: { archivedWorkspaceRetentionDays: 1 },
			})
			.run();
		expect((await run()).sort()).toEqual([old, recent].sort());
	});

	test.each([
		{ stored: null, hours: 24, delay: DAY_MS },
		{ stored: 0, hours: 0, delay: 60_000 },
		{ stored: 3, hours: 72, delay: 3 * DAY_MS },
		{ stored: 7, hours: 168, delay: 7 * DAY_MS },
	])("archiving preserves a stored retention of $stored and uses $hours hours", async ({
		stored,
		hours,
		delay,
	}) => {
		const db = scenario.host.db;
		db.insert(hostSettings)
			.values({ id: 1, archivedWorkspaceRetentionDays: stored })
			.onConflictDoUpdate({
				target: hostSettings.id,
				set: { archivedWorkspaceRetentionDays: stored },
			})
			.run();
		const caller = archivedWorkspaceRetentionRouter.createCaller({
			db,
			isAuthenticated: true,
		} as unknown as HostServiceContext);
		expect((await caller.get()).hours).toBe(hours);
		const row = archiveLocalWorkspace(
			{
				db: scenario.host.db,
				eventBus: {
					broadcastWorkspaceChanged: () => {},
					broadcastWorkspaceDeletionCommitted: () => {},
					rememberHardDeletion: () => {},
				} as never,
			},
			scenario.workspaceId,
			"sidebar",
		);
		if (!row?.archivedAt) throw new Error("Archive failed");
		expect(await caller.get()).toEqual({
			days: stored ?? 0,
			hours,
			overrides: [],
		});
		expect(await run([], row.archivedAt + delay - 1)).toEqual([]);
		expect(await run([], row.archivedAt + delay)).toEqual([
			scenario.workspaceId,
		]);
		expect(
			db
				.select({ days: hostSettings.archivedWorkspaceRetentionDays })
				.from(hostSettings)
				.get()?.days,
		).toBe(stored);
	});

	test("a longer setting saved during preparation stops a retention delete", async () => {
		const { host, workspaceId } = scenario;
		const ctx = {
			db: host.db,
			eventBus: host.eventBus,
			api: host.api,
		} as HostServiceContext;
		const row = archiveLocalWorkspace(ctx, workspaceId, "sidebar");
		if (!row?.archivedAt) throw new Error("Archive failed");
		const count = await runArchivedWorkspaceCleanup(ctx, {
			now: row.archivedAt + 25 * HOUR_MS,
			prepare: async () => {
				await host.trpc.settings.archivedWorkspaceRetention.set.mutate({
					days: 7,
				});
				return true;
			},
		});
		expect(
			(await host.trpc.settings.archivedWorkspaceRetention.get.query()).hours,
		).toBe(168);
		expect(
			host.db
				.select({ reason: workspaces.archiveReason })
				.from(workspaces)
				.where(eq(workspaces.id, workspaceId))
				.get()?.reason,
		).toBe("user");
		expect(count).toBe(0);
	});

	test("a delete that fails waits an hour, unless the workspace is archived again", async () => {
		const id = seedArchived("stuck", NOW - 5 * DAY_MS, "user");
		const ctx = { db: scenario.host.db } as unknown as HostServiceContext;
		let tries = 0;
		const cleanup = (now: number) =>
			runArchivedWorkspaceCleanup(ctx, {
				now,
				prepare: async () => true,
				destroy: async () => {
					tries++;
					throw new Error("Operation not permitted");
				},
			});
		await cleanup(NOW);
		await cleanup(NOW + 1);
		await cleanup(NOW + HOUR_MS - 1);
		expect(tries).toBe(1);
		await cleanup(NOW + HOUR_MS);
		expect(tries).toBe(2);

		scenario.host.db
			.update(workspaces)
			.set({ archivedAt: NOW - 5 * DAY_MS + 1 })
			.where(eq(workspaces.id, id))
			.run();
		await cleanup(NOW + HOUR_MS + 1);
		expect(tries).toBe(3);
	});

	test("a delete that keeps failing does not loop through the archive stop", async () => {
		const { host } = scenario;
		const id = seedArchived("looping", Date.now() - 5 * DAY_MS, "user");
		const ctx = {
			db: host.db,
			eventBus: host.eventBus,
			api: host.api,
		} as HostServiceContext;
		let tries = 0;
		const stop = startArchivedWorkspaceStop({
			db: host.db,
			eventBus: host.eventBus,
			closeChats: async () => {},
			listLiveSessions: async () => [],
			onStopped: () =>
				void runArchivedWorkspaceCleanup(ctx, {
					prepare: async () => true,
					destroy: async () => {
						tries++;
						const previous = tombstoneLocalWorkspace(ctx, id, "deleted");
						await Bun.sleep(1);
						if (previous) restoreLocalWorkspaceTombstone(ctx, id, previous);
						throw new Error("Operation not permitted");
					},
				}),
		});
		try {
			await Bun.sleep(300);
		} finally {
			stop();
		}
		expect(tries).toBe(1);
		expect(
			host.db
				.select({ reason: workspaces.archiveReason })
				.from(workspaces)
				.where(eq(workspaces.id, id))
				.get()?.reason,
		).toBe("user");
	});

	test("keeps archives for the host's retention setting", async () => {
		seedArchived("two-days", NOW - 2 * DAY_MS, "user");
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

	test("keeps archives 1 hour or 1 day for the stored -1 and 1", async () => {
		const twoHoursOld = seedArchived("two-hours", NOW - 2 * HOUR_MS, "user");
		const halfDayOld = seedArchived("half-day", NOW - 12 * HOUR_MS, "user");
		scenario.host.db
			.insert(hostSettings)
			.values({ id: 1, archivedWorkspaceRetentionDays: 1 })
			.onConflictDoUpdate({
				target: hostSettings.id,
				set: { archivedWorkspaceRetentionDays: 1 },
			})
			.run();
		expect(await run()).toEqual([]);

		scenario.host.db
			.update(hostSettings)
			.set({ archivedWorkspaceRetentionDays: -1 })
			.run();
		expect((await run()).sort()).toEqual([twoHoursOld, halfDayOld].sort());
	});
});
