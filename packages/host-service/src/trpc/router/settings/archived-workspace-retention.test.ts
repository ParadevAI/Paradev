import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { archivedWorkspaceRetentionRouter } from "./archived-workspace-retention";
import { worktreeLocationRouter } from "./worktree-location";

function createContext() {
	const db = drizzle(new Database(":memory:"), { schema });
	migrate(db, {
		migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
	});
	return {
		db,
		userId: "owner",
		isAuthenticated: true,
	} as unknown as HostServiceContext;
}

function storedValue(ctx: HostServiceContext) {
	return ctx.db
		.select({ hours: schema.userArchiveRetention.hours })
		.from(schema.userArchiveRetention)
		.get()?.hours;
}

function createCaller() {
	return archivedWorkspaceRetentionRouter.createCaller(createContext());
}

describe("settings.archivedWorkspaceRetention", () => {
	it("keeps archived workspaces for 1 day until set", async () => {
		expect(await createCaller().get()).toEqual({
			userId: "owner",
			days: 0,
			hours: 24,
			overrides: [],
		});
	});

	it("stores immediately, 3 or 7 days from a client that sends days", async () => {
		const caller = createCaller();
		expect(await caller.set({ days: 7 })).toEqual({
			userId: "owner",
			days: 7,
			hours: 168,
			overrides: [],
		});
		expect(await caller.get()).toEqual({
			userId: "owner",
			days: 7,
			hours: 168,
			overrides: [],
		});
		await caller.set({ days: 0 });
		expect(await caller.get()).toEqual({
			userId: "owner",
			days: 0,
			hours: 0,
			overrides: [],
		});
	});

	it("stores 1 hour and 1 day, and shows clients without hours no longer retention", async () => {
		const ctx = createContext();
		const caller = archivedWorkspaceRetentionRouter.createCaller(ctx);
		expect(await caller.set({ hours: 1 })).toEqual({
			userId: "owner",
			days: 0,
			hours: 1,
			overrides: [],
		});
		expect(storedValue(ctx)).toBe(1);
		expect(await caller.set({ hours: 24 })).toEqual({
			userId: "owner",
			days: 0,
			hours: 24,
			overrides: [],
		});
		expect(storedValue(ctx)).toBe(24);
		expect(await caller.set({ hours: 72 })).toEqual({
			userId: "owner",
			days: 3,
			hours: 72,
			overrides: [],
		});
		expect(storedValue(ctx)).toBe(72);
	});

	it("a first save keeps the worktree location a v1 install handed over", async () => {
		const legacyEnv = "SUPERSET_LEGACY_WORKTREE_BASE_DIR";
		const previous = process.env[legacyEnv];
		process.env[legacyEnv] = "/tmp/legacy-worktrees";
		try {
			const ctx = createContext();
			await archivedWorkspaceRetentionRouter.createCaller(ctx).set({ days: 7 });
			const location = await worktreeLocationRouter.createCaller(ctx).get();
			expect(location.worktreeBaseDir).toBe("/tmp/legacy-worktrees");
		} finally {
			if (previous === undefined) delete process.env[legacyEnv];
			else process.env[legacyEnv] = previous;
		}
	});

	it("never applies a shared immediate setting or another user's override", async () => {
		const ctx = createContext();
		ctx.db
			.insert(schema.hostSettings)
			.values({ id: 1, archivedWorkspaceRetentionDays: 0 })
			.run();
		const a = archivedWorkspaceRetentionRouter.createCaller(ctx);
		const b = archivedWorkspaceRetentionRouter.createCaller({
			...ctx,
			userId: "teammate",
		});
		expect((await a.get()).hours).toBe(24);
		await a.set({ hours: 1 });
		await b.set({ days: 7 });
		expect((await a.get()).hours).toBe(1);
		await expect(
			b.setPersonal({ hours: 0, expectedUserId: "owner" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect((await b.get()).hours).toBe(168);
		const anonymous = archivedWorkspaceRetentionRouter.createCaller({
			...ctx,
			userId: undefined,
		});
		await expect(anonymous.set({ hours: 0 })).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	});
	it("a downgraded worker keeps the longest personal window without changing other users' defaults", async () => {
		const ctx = createContext();
		ctx.db
			.insert(schema.hostSettings)
			.values({ id: 1, archivedWorkspaceRetentionDays: -1 })
			.run();
		const caller = archivedWorkspaceRetentionRouter.createCaller(ctx);
		await caller.setPersonal({ hours: 168, expectedUserId: "owner" });
		const other = archivedWorkspaceRetentionRouter.createCaller({
			...ctx,
			userId: "other",
		});
		expect((await other.get()).hours).toBe(24);
		await other.set({ hours: 0 });
		const legacy = ctx.db.select().from(schema.hostSettings).get();
		expect(legacy?.archivedWorkspaceRetentionDays).toBe(7);
		expect((await caller.get()).hours).toBe(168);
	});
	it("refuses other values", async () => {
		const caller = createCaller();
		await expect(caller.set({ days: 5 as 3 })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
		await expect(caller.set({ days: 1 as 3 })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
		await expect(caller.set({ hours: 2 as 1 })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
		// @ts-expect-error A client must send one unit.
		await expect(caller.set({ days: 7, hours: 1 })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
		// @ts-expect-error A client must send a duration.
		await expect(caller.set({})).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});
});
