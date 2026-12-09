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
