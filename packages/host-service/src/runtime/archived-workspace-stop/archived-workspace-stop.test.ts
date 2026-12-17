import { Database } from "bun:sqlite";
import { describe, expect, it } from "bun:test";
import { resolve } from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../db/index.ts";
import * as schema from "../../db/schema.ts";
import { terminalSessions, workspaces } from "../../db/schema.ts";
import type { EventBus } from "../../events/index.ts";
import {
	ARCHIVE_STOP_GRACE_MS,
	loadArchivedWorkspaces,
	planArchivedSuspends,
	startArchivedWorkspaceStop,
} from "./archived-workspace-stop.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dir, "../../../drizzle");

function createTestDb(): HostDb {
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
	return db as unknown as HostDb;
}

describe("planArchivedSuspends", () => {
	const NOW = 1_000_000_000;
	const PAST_GRACE = NOW - ARCHIVE_STOP_GRACE_MS - 1;
	const activeRow = { status: "active", originWorkspaceId: "ws-1" };

	it("suspends a live session once its workspace has been archived past the grace", () => {
		const plan = planArchivedSuspends({
			liveSessions: [{ id: "term-1" }],
			rowById: new Map([["term-1", activeRow]]),
			archivedWorkspaces: new Map([["ws-1", PAST_GRACE]]),
			now: NOW,
		});
		expect(plan.suspend).toEqual(["term-1"]);
	});

	it("leaves sessions alone inside the grace window (the undo toast must get the same pty back)", () => {
		const plan = planArchivedSuspends({
			liveSessions: [{ id: "term-1" }],
			rowById: new Map([["term-1", activeRow]]),
			archivedWorkspaces: new Map([["ws-1", NOW - ARCHIVE_STOP_GRACE_MS + 1]]),
			now: NOW,
		});
		expect(plan.suspend).toEqual([]);
	});

	it("never suspends a session whose workspace is not archived", () => {
		const plan = planArchivedSuspends({
			liveSessions: [{ id: "term-1" }, { id: "term-2" }],
			rowById: new Map([
				["term-1", activeRow],
				["term-2", { status: "active", originWorkspaceId: "ws-2" }],
			]),
			archivedWorkspaces: new Map([["ws-2", PAST_GRACE]]),
			now: NOW,
		});
		expect(plan.suspend).toEqual(["term-2"]);
	});

	it("lets dispose supersede suspend for a row the orphan pass already condemns", () => {
		const plan = planArchivedSuspends({
			liveSessions: [{ id: "term-1" }],
			rowById: new Map([
				["term-1", { ...activeRow, disposeRequestedAt: NOW - 1 }],
			]),
			archivedWorkspaces: new Map([["ws-1", PAST_GRACE]]),
			now: NOW,
		});
		expect(plan.suspend).toEqual([]);
	});

	it("is idempotent: an already-suspended session is no longer alive, so it is never planned again", () => {
		const plan = planArchivedSuspends({
			liveSessions: [],
			rowById: new Map([
				["term-1", { status: "suspended", originWorkspaceId: "ws-1" }],
			]),
			archivedWorkspaces: new Map([["ws-1", PAST_GRACE]]),
			now: NOW,
		});
		expect(plan.suspend).toEqual([]);
	});

	it("never suspends a session created after the archive (deliberate new use)", () => {
		// A CLI or automation opened this terminal in the archived workspace;
		// creation also unarchives, but even racing that, an older archive must
		// not reap a shell someone just started.
		const plan = planArchivedSuspends({
			liveSessions: [{ id: "old" }, { id: "new" }],
			rowById: new Map([
				["old", { ...activeRow, createdAt: PAST_GRACE - 10_000 }],
				["new", { ...activeRow, createdAt: PAST_GRACE + 10_000 }],
			]),
			archivedWorkspaces: new Map([["ws-1", PAST_GRACE]]),
			now: NOW,
		});
		expect(plan.suspend).toEqual(["old"]);
	});

	it("skips rowless, workspace-less, and non-active rows", () => {
		const plan = planArchivedSuspends({
			liveSessions: [
				{ id: "rowless" },
				{ id: "no-workspace" },
				{ id: "exited" },
			],
			rowById: new Map([
				["no-workspace", { status: "active", originWorkspaceId: null }],
				["exited", { status: "exited", originWorkspaceId: "ws-1" }],
			]),
			archivedWorkspaces: new Map([["ws-1", PAST_GRACE]]),
			now: NOW,
		});
		expect(plan.suspend).toEqual([]);
	});
});

describe("loadArchivedWorkspaces", () => {
	it("lists user-archived rows only: tombstones belong to destroy, live rows are not archived", () => {
		const db = createTestDb();
		const base = {
			projectId: null,
			worktreePath: "/tmp/x",
			branch: "b",
			name: "b",
			type: "session" as const,
		};
		db.insert(schema.workspaces)
			.values([
				{ ...base, id: "live", worktreePath: "/tmp/live" },
				{
					...base,
					id: "user",
					worktreePath: "/tmp/user",
					archivedAt: 5,
					archiveReason: "user",
				},
				{
					...base,
					id: "gone",
					worktreePath: "/tmp/gone",
					archivedAt: 6,
					archiveReason: "deleted",
				},
				{
					...base,
					id: "merged",
					worktreePath: "/tmp/merged",
					archivedAt: 7,
					archiveReason: "merged",
				},
			])
			.run();
		expect([...loadArchivedWorkspaces(db)]).toEqual([["user", 5]]);
	});
});

describe("startArchivedWorkspaceStop", () => {
	type Listener = Parameters<EventBus["onWorkspaceChanged"]>[0];

	function setup({
		archivedAt,
		failedCloses = 0,
	}: {
		archivedAt: number | null;
		failedCloses?: number;
	}) {
		const db = createTestDb();
		db.insert(workspaces)
			.values({
				id: "ws-1",
				projectId: null,
				worktreePath: "/tmp/ws-1",
				branch: "b",
				name: "b",
				type: "session",
				archivedAt,
				archiveReason: archivedAt === null ? null : "user",
			})
			.run();
		db.insert(terminalSessions)
			.values({
				id: "term-1",
				status: "active",
				originWorkspaceId: "ws-1",
				createdAt: Date.now() - 60_000,
			})
			.run();
		const listeners = new Set<Listener>();
		const eventBus = {
			onWorkspaceChanged: (listener: Listener) => {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
			broadcastTerminalLifecycle: () => {},
		} as unknown as EventBus;
		const closed: string[] = [];

		const setArchivedAt = (next: number | null) => {
			db.update(workspaces)
				.set({ archivedAt: next, archiveReason: next === null ? null : "user" })
				.where(eq(workspaces.id, "ws-1"))
				.run();
			for (const listener of listeners) {
				listener({
					workspaceId: "ws-1",
					eventType: "updated",
					workspace: {
						archivedAt: next,
						archiveReason: next === null ? null : "user",
					},
					occurredAt: Date.now(),
				} as Parameters<Listener>[0]);
			}
		};
		const terminalStatus = () =>
			db
				.select({ status: terminalSessions.status })
				.from(terminalSessions)
				.where(eq(terminalSessions.id, "term-1"))
				.get()?.status;

		return {
			start: (graceMs: number, sweepIntervalMs = 60_000) =>
				startArchivedWorkspaceStop({
					db,
					eventBus,
					closeChats: async (workspaceId) => {
						closed.push(workspaceId);
						if (closed.length <= failedCloses) throw new Error("close failed");
					},
					listLiveSessions: async () => [{ id: "term-1" }],
					graceMs,
					sweepIntervalMs,
				}),
			setArchivedAt,
			terminalStatus,
			closed,
		};
	}

	async function waitFor(check: () => boolean): Promise<void> {
		const deadline = Date.now() + 1_000;
		while (!check()) {
			if (Date.now() > deadline) throw new Error("condition not met in 1s");
			await Bun.sleep(5);
		}
	}

	it("stops the terminals and chats one grace after the archive, without a sweep", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10);

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.closed.length > 0);
		stop();

		expect(ws.closed).toEqual(["ws-1"]);
		expect(ws.terminalStatus()).toBe("suspended");
	});

	it("an unarchive inside the grace keeps the terminals and chats", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(30);

		ws.setArchivedAt(Date.now());
		ws.setArchivedAt(null);
		await Bun.sleep(90);
		stop();

		expect(ws.closed).toEqual([]);
		expect(ws.terminalStatus()).toBe("active");
	});

	it("a later change to a workspace it has stopped does not stop it again", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10);

		const archivedAt = Date.now();
		ws.setArchivedAt(archivedAt);
		await waitFor(() => ws.closed.length > 0);
		ws.setArchivedAt(archivedAt);
		await Bun.sleep(50);
		stop();

		expect(ws.closed).toEqual(["ws-1"]);
	});

	it("the sweep stops each archive once, so a chat used after the stop keeps running", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10, 15);

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.closed.length > 0);
		await Bun.sleep(80);
		stop();

		expect(ws.closed).toEqual(["ws-1"]);
	});

	it("the sweep retries an archive whose stop failed, then leaves it", async () => {
		const ws = setup({ archivedAt: null, failedCloses: 1 });
		const stop = ws.start(10, 15);

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.closed.length > 1);
		await Bun.sleep(80);
		stop();

		expect(ws.closed).toEqual(["ws-1", "ws-1"]);
	});

	it("stops workspaces archived before the host started", async () => {
		const ws = setup({ archivedAt: Date.now() - 1_000 });
		const stop = ws.start(10);

		await waitFor(() => ws.closed.length > 0);
		stop();

		expect(ws.closed).toEqual(["ws-1"]);
		expect(ws.terminalStatus()).toBe("suspended");
	});
});
