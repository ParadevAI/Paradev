import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import * as schema from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { archivedWorkspaceRetentionRouter } from "./archived-workspace-retention";

function createCaller() {
	const db = drizzle(new Database(":memory:"), { schema });
	migrate(db, {
		migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
	});
	const ctx = { db, isAuthenticated: true } as unknown as HostServiceContext;
	return archivedWorkspaceRetentionRouter.createCaller(ctx);
}

describe("settings.archivedWorkspaceRetention", () => {
	it("keeps archived workspaces 3 days until set", async () => {
		expect(await createCaller().get()).toEqual({ days: 3 });
	});

	it("stores immediately, 3 or 7 days", async () => {
		const caller = createCaller();
		expect(await caller.set({ days: 7 })).toEqual({ days: 7 });
		expect(await caller.get()).toEqual({ days: 7 });
		await caller.set({ days: 0 });
		expect(await caller.get()).toEqual({ days: 0 });
	});

	it("refuses other values", async () => {
		await expect(createCaller().set({ days: 5 as 3 })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});
});
