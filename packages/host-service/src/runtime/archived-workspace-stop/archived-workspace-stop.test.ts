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
	waitForArchiveTeardown,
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
	type Deps = Partial<Parameters<typeof startArchivedWorkspaceStop>[0]>;

	function setup({
		archivedAt,
		teardownRanAt: initialTeardownRanAt = null,
	}: {
		archivedAt: number | null;
		teardownRanAt?: number | null;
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
				teardownRanAt: initialTeardownRanAt,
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
		const log: string[] = [];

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
		const count = (entry: string) => log.filter((e) => e === entry).length;
		const teardownRanAt = () =>
			db
				.select({ teardownRanAt: workspaces.teardownRanAt })
				.from(workspaces)
				.where(eq(workspaces.id, "ws-1"))
				.get()?.teardownRanAt ?? null;
		const addArchivedWorkspace = (id: string, archivedAt: number) =>
			db
				.insert(workspaces)
				.values({
					id,
					projectId: null,
					worktreePath: `/tmp/${id}`,
					branch: id,
					name: id,
					type: "session",
					archivedAt,
					archiveReason: "user",
				})
				.run();

		return {
			start: (graceMs: number, sweepIntervalMs = 60_000, deps: Deps = {}) =>
				startArchivedWorkspaceStop({
					db,
					eventBus,
					closeChats: async (workspaceId) => {
						log.push(`close:${workspaceId}`);
					},
					resolveTeardown: async (workspaceId) => async () => {
						log.push(`teardown:${workspaceId}`);
						return true;
					},
					runSetup: async (workspaceId) => {
						log.push(`setup:${workspaceId}`);
					},
					listLiveSessions: async () =>
						terminalStatus() === "active" ? [{ id: "term-1" }] : [],
					graceMs,
					sweepIntervalMs,
					...deps,
				}),
			setArchivedAt,
			terminalStatus,
			teardownRanAt,
			addArchivedWorkspace,
			log,
			count,
		};
	}

	async function waitFor(check: () => boolean): Promise<void> {
		const deadline = Date.now() + 1_000;
		while (!check()) {
			if (Date.now() > deadline) throw new Error("condition not met in 1s");
			await Bun.sleep(5);
		}
	}

	it("tears down, then stops the terminals and chats, one grace after the archive", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10);

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("close:ws-1") > 0);
		stop();

		expect(ws.log).toEqual(["teardown:ws-1", "close:ws-1"]);
		expect(ws.terminalStatus()).toBe("suspended");
	});

	it("an unarchive inside the grace keeps everything and runs no setup", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(30);

		ws.setArchivedAt(Date.now());
		ws.setArchivedAt(null);
		await Bun.sleep(90);
		stop();

		expect(ws.log).toEqual([]);
		expect(ws.terminalStatus()).toBe("active");
	});

	it("an unarchive after the teardown runs setup once", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10);

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("close:ws-1") > 0);
		ws.setArchivedAt(null);
		ws.setArchivedAt(null);
		await waitFor(() => ws.count("setup:ws-1") > 0);
		await Bun.sleep(30);
		stop();

		expect(ws.count("setup:ws-1")).toBe(1);
	});

	it("an unarchive during the teardown runs setup after the teardown ends", async () => {
		const ws = setup({ archivedAt: null });
		let finishTeardown = () => {};
		const stop = ws.start(10, 60_000, {
			resolveTeardown: async () => () =>
				new Promise<boolean>((resolve) => {
					ws.log.push("teardown:start");
					finishTeardown = () => {
						ws.log.push("teardown:end");
						resolve(true);
					};
				}),
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("teardown:start") > 0);
		ws.setArchivedAt(null);
		await Bun.sleep(20);
		finishTeardown();
		await waitFor(() => ws.count("setup:ws-1") > 0);
		stop();

		expect(ws.log).toEqual(["teardown:start", "teardown:end", "setup:ws-1"]);
		expect(ws.terminalStatus()).toBe("active");
	});

	it("a restore runs no setup when the workspace is archived again before the teardown ends", async () => {
		const ws = setup({ archivedAt: null });
		let finishTeardown = () => {};
		const stop = ws.start(10, 60_000, {
			resolveTeardown: async () => () =>
				new Promise<boolean>((resolve) => {
					ws.log.push("teardown:start");
					finishTeardown = () => resolve(true);
				}),
		});

		const archivedAt = Date.now();
		ws.setArchivedAt(archivedAt);
		await waitFor(() => ws.count("teardown:start") > 0);
		ws.setArchivedAt(null);
		ws.setArchivedAt(archivedAt + 1);
		finishTeardown();
		await Bun.sleep(30);
		stop();

		expect(ws.count("setup:ws-1")).toBe(0);
		expect(ws.teardownRanAt()).not.toBeNull();
	});

	it("a failed teardown is not recorded and not run again, so a restore runs no setup", async () => {
		const ws = setup({ archivedAt: null });
		let attempts = 0;
		const stop = ws.start(10, 15, {
			resolveTeardown: async () => async () => {
				attempts += 1;
				return false;
			},
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("close:ws-1") > 0);
		await Bun.sleep(60);
		ws.setArchivedAt(null);
		await Bun.sleep(30);
		stop();

		expect(attempts).toBe(1);
		expect(ws.teardownRanAt()).toBeNull();
		expect(ws.count("setup:ws-1")).toBe(0);
	});

	it("waitForArchiveTeardown resolves once the running teardown ends", async () => {
		const ws = setup({ archivedAt: null });
		let finishTeardown = () => {};
		const stop = ws.start(10, 60_000, {
			resolveTeardown: async () => () =>
				new Promise<boolean>((resolve) => {
					ws.log.push("teardown:start");
					finishTeardown = () => resolve(true);
				}),
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("teardown:start") > 0);
		let waited = false;
		const waiting = waitForArchiveTeardown("ws-1").then(() => {
			waited = true;
		});
		await Bun.sleep(20);
		expect(waited).toBe(false);
		finishTeardown();
		await waiting;
		stop();

		expect(ws.teardownRanAt()).not.toBeNull();
	});

	it("a slow teardown does not hold up another workspace's stop", async () => {
		const ws = setup({ archivedAt: Date.now() - 1_000 });
		ws.addArchivedWorkspace("ws-2", Date.now() - 1_000);
		let finishTeardown = () => {};
		const stop = ws.start(10, 60_000, {
			resolveTeardown: async (workspaceId) =>
				workspaceId === "ws-1"
					? () =>
							new Promise<boolean>((resolve) => {
								finishTeardown = () => resolve(true);
							})
					: null,
		});

		await waitFor(() => ws.count("close:ws-2") > 0);
		expect(ws.count("close:ws-1")).toBe(0);
		finishTeardown();
		await waitFor(() => ws.count("close:ws-1") > 0);
		stop();
	});

	it("closes the chats when listing terminals fails, and retries the terminals", async () => {
		const ws = setup({ archivedAt: null });
		let daemonUp = false;
		const stop = ws.start(10, 15, {
			listLiveSessions: async () => {
				if (!daemonUp) throw new Error("daemon unavailable");
				return ws.terminalStatus() === "active" ? [{ id: "term-1" }] : [];
			},
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("close:ws-1") > 0);
		expect(ws.terminalStatus()).toBe("active");
		daemonUp = true;
		await waitFor(() => ws.terminalStatus() === "suspended");
		stop();

		expect(ws.count("close:ws-1")).toBe(1);
	});

	it("the sweep runs setup for a workspace unarchived after its teardown while nothing listened", async () => {
		const ws = setup({ archivedAt: null, teardownRanAt: Date.now() - 5_000 });
		const stop = ws.start(10);

		await waitFor(() => ws.count("setup:ws-1") > 0);
		stop();

		expect(ws.teardownRanAt()).toBeNull();
	});

	it("an unarchive runs no setup when the workspace had no teardown to run", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10, 60_000, { resolveTeardown: async () => null });

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("close:ws-1") > 0);
		ws.setArchivedAt(null);
		await Bun.sleep(30);
		stop();

		expect(ws.log).toEqual(["close:ws-1"]);
	});

	it("a later change to a workspace it has stopped does not stop it again", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10);

		const archivedAt = Date.now();
		ws.setArchivedAt(archivedAt);
		await waitFor(() => ws.count("close:ws-1") > 0);
		ws.setArchivedAt(archivedAt);
		await Bun.sleep(50);
		stop();

		expect(ws.count("close:ws-1")).toBe(1);
		expect(ws.count("teardown:ws-1")).toBe(1);
	});

	it("after a restart, a change to a workspace the start sweep stopped does not stop it again", async () => {
		const archivedAt = Date.now() - 1_000;
		const ws = setup({ archivedAt });
		const stop = ws.start(10);

		await waitFor(() => ws.count("close:ws-1") > 0);
		ws.setArchivedAt(archivedAt);
		await Bun.sleep(50);
		stop();

		expect(ws.count("close:ws-1")).toBe(1);
	});

	it("the sweep stops each archive once, so a chat used after the stop keeps running", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10, 15);

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("close:ws-1") > 0);
		await Bun.sleep(80);
		stop();

		expect(ws.count("close:ws-1")).toBe(1);
		expect(ws.count("teardown:ws-1")).toBe(1);
	});

	it("the sweep leaves a workspace whose timer stop is still running", async () => {
		const ws = setup({ archivedAt: null });
		const stop = ws.start(10, 5, {
			listLiveSessions: async () => {
				await Bun.sleep(40);
				return [{ id: "term-1" }];
			},
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => ws.count("close:ws-1") > 0);
		await Bun.sleep(80);
		stop();

		expect(ws.count("close:ws-1")).toBe(1);
	});

	it("the sweep retries a terminal whose kill did not happen, then leaves it", async () => {
		const ws = setup({ archivedAt: null });
		const attempts: string[] = [];
		const stop = ws.start(10, 15, {
			suspendSession: async (terminalId) => {
				attempts.push(terminalId);
				return { suspended: attempts.length > 1 };
			},
			listLiveSessions: async () =>
				attempts.length > 1 ? [] : [{ id: "term-1" }],
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => attempts.length > 1);
		await Bun.sleep(80);
		stop();

		expect(attempts).toEqual(["term-1", "term-1"]);
		expect(ws.count("teardown:ws-1")).toBe(1);
	});

	it("the sweep retries an archive whose chat close failed, then leaves it", async () => {
		const ws = setup({ archivedAt: null });
		let closes = 0;
		const stop = ws.start(10, 15, {
			closeChats: async () => {
				closes += 1;
				if (closes === 1) throw new Error("close failed");
			},
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => closes > 1);
		await Bun.sleep(80);
		stop();

		expect(closes).toBe(2);
	});

	it("stops workspaces archived before the host started", async () => {
		const ws = setup({ archivedAt: Date.now() - 1_000 });
		const stop = ws.start(10);

		await waitFor(() => ws.count("close:ws-1") > 0);
		stop();

		expect(ws.log).toEqual(["teardown:ws-1", "close:ws-1"]);
		expect(ws.terminalStatus()).toBe("suspended");
	});

	it("an archive made just before the host started stops at its grace, not at the next sweep", async () => {
		const ws = setup({ archivedAt: Date.now() });
		const stop = ws.start(30);

		await waitFor(() => ws.count("close:ws-1") > 0);
		stop();

		expect(ws.terminalStatus()).toBe("suspended");
	});

	it("a sweep that cannot read the database throws nothing and the next sweep runs", async () => {
		const sqlite = new Database(":memory:");
		const db = drizzle(sqlite, { schema }) as unknown as HostDb;
		migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });
		sqlite.close();
		const warnings: unknown[] = [];
		const warn = console.warn;
		console.warn = (...args: unknown[]) => {
			warnings.push(args[0]);
		};
		try {
			const stop = startArchivedWorkspaceStop({
				db,
				closeChats: async () => {},
				sweepIntervalMs: 15,
			});
			await Bun.sleep(60);
			stop();
		} finally {
			console.warn = warn;
		}

		expect(
			warnings.filter((w) => String(w).includes("sweep failed")).length,
		).toBeGreaterThan(1);
	});

	it("tells the caller once a workspace has stopped", async () => {
		const ws = setup({ archivedAt: null });
		let stopped = 0;
		const stop = ws.start(10, 60_000, {
			onStopped: () => {
				stopped += 1;
			},
		});

		ws.setArchivedAt(Date.now());
		await waitFor(() => stopped > 0);
		stop();

		expect(stopped).toBe(1);
	});
});
