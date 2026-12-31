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
				prepare: async (_ctx, id) =>
					kept.includes(id) ? "nested-repository" : "ready",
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

	test("reports only the latest skipped archives with their original archive time", async () => {
		const archivedAt = NOW - 4 * DAY_MS;
		const id = seedArchived("nested", archivedAt, "user");
		const retention = scenario.host.trpc.settings.archivedWorkspaceRetention;
		await run([id]);
		expect((await retention.get.query()).skipped).toEqual([
			{ id, archivedAt, reason: "nested-repository" },
		]);
		await run();
		expect((await retention.get.query()).skipped).toBeUndefined();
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
			userId: "owner",
		} as unknown as HostServiceContext);
		expect((await caller.get()).overrides).toEqual([
			{ id: old, archivedAt: NOW - 36 * HOUR_MS, hours: 72 },
		]);
		expect(await run()).toEqual([recent]);
		await caller.set({ hours: 24 });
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
		const caller = archivedWorkspaceRetentionRouter.createCaller({
			db,
			isAuthenticated: true,
			userId: "owner",
		} as unknown as HostServiceContext);
		if (stored !== null) await caller.set({ days: stored as 0 | 3 | 7 });
		expect((await caller.get()).hours).toBe(hours);
		const row = archiveLocalWorkspace(
			{
				db: scenario.host.db,
				userId: "owner",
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
			userId: "owner",
			days: stored ?? 0,
			hours,
			overrides: [],
		});
		expect(await run([], row.archivedAt + delay - 1)).toEqual([]);
		expect(await run([], row.archivedAt + delay)).toEqual([
			scenario.workspaceId,
		]);
	});

	test("a longer setting saved during preparation stops a retention delete", async () => {
		const { host, workspaceId } = scenario;
		const ctx = {
			db: host.db,
			userId: "owner",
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
				return "ready";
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
					prepare: async () => "ready",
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

	test("startup protects a downgrade even before a personal preference is saved", async () => {
		const { db, trpc } = scenario.host;
		const settings = () => db.select().from(hostSettings).get();
		expect(settings()?.archivedWorkspaceRetentionDays).toBe(7);
		expect(
			(await trpc.settings.archivedWorkspaceRetention.get.query()).hours,
		).toBe(24);
	});
	test("a downgrade cannot shorten retention and a deliberate seven-day choice survives", async () => {
		const { db, trpc } = scenario.host;
		const writeLegacy = (days: number) =>
			db
				.update(hostSettings)
				.set({ archivedWorkspaceRetentionDays: days })
				.run();
		await trpc.settings.archivedWorkspaceRetention.set.mutate({ hours: 1 });
		const other = archivedWorkspaceRetentionRouter.createCaller({
			db,
			isAuthenticated: true,
			userId: "other",
		} as HostServiceContext);
		expect((await other.get()).hours).toBe(24);
		expect(() => writeLegacy(0)).toThrow();
		writeLegacy(7);
		expect((await other.get()).hours).toBe(168);
		expect(
			(await trpc.settings.archivedWorkspaceRetention.get.query()).hours,
		).toBe(1);
	});
	test("keeps archives for the owner's retention setting", async () => {
		seedArchived("two-days", NOW - 2 * DAY_MS, "user");
		const fiveDaysOld = seedArchived("five-days", NOW - 5 * DAY_MS, "user");
		const retention = scenario.host.trpc.settings.archivedWorkspaceRetention;
		await retention.set.mutate({ days: 7 });
		expect(await run()).toEqual([]);
		await retention.set.mutate({ days: 3 });
		expect(await run()).toEqual([fiveDaysOld]);
	});

	test("uses each creator's limit and never selects unknown owners", async () => {
		const mine = seedArchived("mine", NOW - 2 * HOUR_MS, "user");
		const theirs = seedArchived("theirs", NOW - 2 * HOUR_MS, "user");
		const unknown = seedArchived("unknown", NOW - 20 * DAY_MS, "user");
		const { db, trpc } = scenario.host;
		db.update(workspaces)
			.set({ createdByUserId: "teammate" })
			.where(eq(workspaces.id, theirs))
			.run();
		db.update(workspaces)
			.set({ createdByUserId: null })
			.where(eq(workspaces.id, unknown))
			.run();
		const teammate = archivedWorkspaceRetentionRouter.createCaller({
			db,
			isAuthenticated: true,
			userId: "teammate",
		} as HostServiceContext);
		await trpc.settings.archivedWorkspaceRetention.set.mutate({ hours: 1 });
		await teammate.set({ days: 7 });
		expect(await run()).toEqual([mine]);
		await run([mine]);
		expect((await teammate.get()).skipped).toBeUndefined();
		expect(
			(await trpc.settings.archivedWorkspaceRetention.get.query()).skipped?.[0]
				?.id,
		).toBe(mine);
		await expect(
			trpc.workspaceCleanup.destroy.mutate({
				workspaceId: theirs,
				force: true,
			}),
		).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
		await expect(
			trpc.workspaces.restore.mutate({ workspaceId: theirs }),
		).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
	});
});
