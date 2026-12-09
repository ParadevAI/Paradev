import { Database } from "bun:sqlite";
import { expect, it } from "bun:test";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { hostAppearanceRouter } from "./host-appearance";

it("persists and validates a host appearance across clients", async () => {
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema });
	migrate(db, {
		migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
	});
	const ctx = { db, isAuthenticated: true } as unknown as HostServiceContext;
	const first = hostAppearanceRouter.createCaller(ctx);
	const second = hostAppearanceRouter.createCaller(ctx);
	expect(await first.get()).toBeNull();
	await first.set({ icon: "prefix", color: "#38bdf8" });
	expect(await second.get()).toEqual({ icon: "prefix", color: "#38bdf8" });
	await expect(
		first.set({ icon: "invalid", color: "red" } as never),
	).rejects.toThrow();
	expect(await second.get()).toEqual({ icon: "prefix", color: "#38bdf8" });
	sqlite.close();
});

it("preserves the legacy worktree location when appearance creates the settings row", async () => {
	const previous = process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR;
	process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR = "/tmp/legacy-worktrees";
	const sqlite = new Database(":memory:");
	try {
		const db = drizzle(sqlite, { schema });
		migrate(db, {
			migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
		});
		const ctx = { db, isAuthenticated: true } as unknown as HostServiceContext;
		await hostAppearanceRouter
			.createCaller(ctx)
			.set({ icon: "server", color: "#123456" });
		expect(db.select().from(schema.hostSettings).get()?.worktreeBaseDir).toBe(
			"/tmp/legacy-worktrees",
		);
	} finally {
		if (previous === undefined)
			delete process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR;
		else process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR = previous;
		sqlite.close();
	}
});

it("does not replace an explicitly cleared worktree location", async () => {
	const previous = process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR;
	process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR = "/tmp/legacy-worktrees";
	const sqlite = new Database(":memory:");
	try {
		const db = drizzle(sqlite, { schema });
		migrate(db, {
			migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
		});
		db.insert(schema.hostSettings)
			.values({ id: 1, worktreeBaseDir: null })
			.run();
		const ctx = { db, isAuthenticated: true } as unknown as HostServiceContext;
		await hostAppearanceRouter
			.createCaller(ctx)
			.set({ icon: "server", color: "#123456" });
		expect(
			db.select().from(schema.hostSettings).get()?.worktreeBaseDir,
		).toBeNull();
	} finally {
		if (previous === undefined)
			delete process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR;
		else process.env.SUPERSET_LEGACY_WORKTREE_BASE_DIR = previous;
		sqlite.close();
	}
});
