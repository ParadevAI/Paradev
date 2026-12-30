import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../db";
import * as schema from "../db/schema";
import { projects, terminalSessions, workspaces } from "../db/schema";
import type { EventBus, TerminalLifecycleEvent } from "../events";
import { renameTerminalSession } from "./terminal";

function setup() {
	const db = drizzle(new Database(":memory:"), {
		schema,
	}) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../drizzle"),
	});
	db.insert(projects).values({ id: "p", repoPath: "/r", name: "p" }).run();
	db.insert(workspaces)
		.values({
			id: "ws-1",
			projectId: "p",
			worktreePath: "/w/ws-1",
			branch: "ws-1",
			name: "ws-1",
		})
		.run();
	db.insert(terminalSessions)
		.values({ id: "t-1", originWorkspaceId: "ws-1" })
		.run();
	const events: TerminalLifecycleEvent[] = [];
	const eventBus = {
		broadcastTerminalLifecycle: (message: TerminalLifecycleEvent) =>
			events.push(message),
	} as unknown as EventBus;
	const rename = (customTitle: string | null) =>
		renameTerminalSession({
			terminalId: "t-1",
			workspaceId: "ws-1",
			customTitle,
			db,
			eventBus,
		});
	return { events, rename };
}

test("a changed name is announced so unattached tabs refetch the list", () => {
	const { events, rename } = setup();
	rename("◐ fix-glyphs");
	expect(events).toHaveLength(1);
	expect(events[0]).toMatchObject({
		eventType: "renamed",
		terminalId: "t-1",
		workspaceId: "ws-1",
	});
});

test("renaming to the name it already has announces nothing", () => {
	const { events, rename } = setup();
	rename("same");
	rename("same");
	expect(events).toHaveLength(1);
});

test("clearing a name is a change too", () => {
	const { events, rename } = setup();
	rename("named");
	rename(null);
	expect(events.map((event) => event.eventType)).toEqual([
		"renamed",
		"renamed",
	]);
});
