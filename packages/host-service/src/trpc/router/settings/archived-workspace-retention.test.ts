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
	return { db, isAuthenticated: true } as unknown as HostServiceContext;
}

function createCaller() {
	return archivedWorkspaceRetentionRouter.createCaller(createContext());
}

describe("settings.archivedWorkspaceRetention", () => {
	it("keeps archived workspaces 3 days until set", async () => {
		expect(await createCaller().get()).toEqual({ days: 3 });
	});

	it("stores immediately, 1, 3 or 7 days", async () => {
		const caller = createCaller();
		expect(await caller.set({ days: 7 })).toEqual({ days: 7 });
		expect(await caller.get()).toEqual({ days: 7 });
		expect(await caller.set({ days: 1 })).toEqual({ days: 1 });
		await caller.set({ days: 0 });
		expect(await caller.get()).toEqual({ days: 0 });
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

	it("refuses other values", async () => {
		await expect(createCaller().set({ days: 5 as 3 })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});
});
