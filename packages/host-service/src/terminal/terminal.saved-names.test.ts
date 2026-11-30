import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../db";
import * as schema from "../db/schema";
import { projects, terminalSessions, workspaces } from "../db/schema";
import { listSavedTerminalNames } from "./terminal";

test("saved names include open sessions whose shell is gone, not ended ones", () => {
	const db = drizzle(new Database(":memory:"), {
		schema,
	}) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
	});
	db.insert(projects).values({ id: "p", repoPath: "/r", name: "p" }).run();
	for (const id of ["ws-1", "ws-2"]) {
		db.insert(workspaces)
			.values({
				id,
				projectId: "p",
				worktreePath: `/w/${id}`,
				branch: id,
				name: id,
			})
			.run();
	}
	db.insert(terminalSessions)
		.values([
			{
				id: "dead-shell",
				originWorkspaceId: "ws-1",
				customTitle: "api server",
			},
			{ id: "unnamed", originWorkspaceId: "ws-1" },
			{
				id: "ended",
				originWorkspaceId: "ws-1",
				customTitle: "old",
				status: "exited",
			},
			{
				id: "killing",
				originWorkspaceId: "ws-1",
				customTitle: "gone",
				disposeRequestedAt: 1,
			},
			{ id: "elsewhere", originWorkspaceId: "ws-2", customTitle: "other" },
		])
		.run();

	expect(listSavedTerminalNames(db, { workspaceId: "ws-1" })).toEqual([
		{ terminalId: "dead-shell", customTitle: "api server" },
	]);
});
