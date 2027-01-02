import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { HostDb } from "../../db/index.ts";
import { terminalSessions, workspaces } from "../../db/schema.ts";
import type { EventBus } from "../../events/index.ts";
import { getDaemonClient } from "../../terminal/daemon-client-singleton.ts";
import {
	shouldReapRow,
	type TerminalRow,
} from "../../terminal/reaper/reaper.ts";
import {
	isTerminalSessionAttached,
	suspendSessionAndWait,
} from "../../terminal/terminal.ts";
import {
	isUserArchived,
	userArchived,
} from "../../workspaces/archive-state.ts";

/**
 * How long an archived workspace's terminals and chats keep running before
 * they are stopped. Comfortably longer than the renderer's undo toast (8s), so
 * an Undo inside the toast always gets the very same processes back;
 * anything later gets a respawned shell with scrollback.
 */
export const ARCHIVE_STOP_GRACE_MS = 60_000;

export const ARCHIVE_STOP_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Live sessions to suspend because their workspace has been archived past the
 * grace window. Pure so the policy is unit testable.
 *
 * Dispose supersedes suspend: a row `shouldReapRow` already condemns is the
 * reaper's job. Only `active` rows qualify — an `exited` row has no pty
 * to kill and a `suspended` one is already done. A session created after
 * the archive is deliberate new use (a CLI or automation opened it; creation
 * also unarchives) and is never suspended by an older archive. Idempotent
 * for free: a suspended session's pty is dead, so it is absent from the next
 * pass's `liveSessions`; no separate "already suspended" marker is needed.
 */
export function planArchivedSuspends({
	liveSessions,
	rowById,
	archivedWorkspaces,
	now,
	graceMs = ARCHIVE_STOP_GRACE_MS,
}: {
	liveSessions: { id: string }[];
	rowById: Map<string, TerminalRow>;
	/** workspaceId → archivedAt (epoch ms) for every user-archived row; a
	 * tombstone's sessions belong to destroy and are never listed here. */
	archivedWorkspaces: Map<string, number>;
	now: number;
	graceMs?: number;
}): { suspend: string[] } {
	const suspend: string[] = [];
	if (archivedWorkspaces.size === 0) return { suspend };
	for (const session of liveSessions) {
		const row = rowById.get(session.id);
		if (!row || !row.originWorkspaceId) continue;
		if (row.status !== "active" || shouldReapRow(row)) continue;
		const archivedAt = archivedWorkspaces.get(row.originWorkspaceId);
		if (archivedAt == null) continue;
		if (now - archivedAt < graceMs) continue;
		if (row.createdAt != null && row.createdAt > archivedAt) continue;
		suspend.push(session.id);
	}
	return { suspend };
}

/** Re-read one workspace's state right before a kill: an unarchive, or an
 * unarchive and a new archive, that lands mid-pass must win over the plan
 * computed at the start of the pass. */
function isWorkspaceStillArchived(
	db: HostDb,
	workspaceId: string,
	plannedArchivedAt: number,
): boolean {
	const row = db
		.select({
			archivedAt: workspaces.archivedAt,
			archiveReason: workspaces.archiveReason,
		})
		.from(workspaces)
		.where(eq(workspaces.id, workspaceId))
		.get();
	return (
		row !== undefined &&
		isUserArchived(row) &&
		row.archivedAt === plannedArchivedAt
	);
}

/** User-archived workspaces whose sessions are this sweep's to suspend. A
 * tombstoned row's sessions belong to destroy, which hard-disposes them. */
export function loadArchivedWorkspaces(db: HostDb): Map<string, number> {
	const rows = db
		.select({ id: workspaces.id, archivedAt: workspaces.archivedAt })
		.from(workspaces)
		.where(userArchived)
		.all();
	const byId = new Map<string, number>();
	for (const row of rows) {
		if (row.archivedAt != null) byId.set(row.id, row.archivedAt);
	}
	return byId;
}

const SUSPEND_CONCURRENCY = 4;

async function runWithConcurrency<T>(
	items: readonly T[],
	limit: number,
	run: (item: T) => Promise<void>,
): Promise<void> {
	let next = 0;
	const workers = Array.from(
		{ length: Math.min(limit, items.length) },
		async () => {
			while (next < items.length) {
				const item = items[next++] as T;
				await run(item);
			}
		},
	);
	await Promise.all(workers);
}

export interface ArchivedWorkspaceStopDeps {
	db: HostDb;
	eventBus?: EventBus;
	closeChats: (workspaceId: string) => Promise<void>;
	/** Null when the workspace has no teardown to run. The teardown resolves
	 * whether it succeeded. */
	resolveTeardown?: (
		workspaceId: string,
	) => Promise<(() => Promise<boolean>) | null>;
	runSetup?: (workspaceId: string) => Promise<void>;
	onStopped?: () => void;
	listLiveSessions?: () => Promise<{ id: string }[]>;
	suspendSession?: (
		terminalId: string,
		workspaceId: string,
		stillWanted: () => boolean,
	) => Promise<{ suspended: boolean }>;
	graceMs?: number;
	sweepIntervalMs?: number;
}

async function listLiveDaemonSessions(): Promise<{ id: string }[]> {
	const daemon = await getDaemonClient();
	return (await daemon.list()).filter((session) => session.alive);
}

function loadTerminalRows(db: HostDb, ids: string[]): Map<string, TerminalRow> {
	if (ids.length === 0) return new Map();
	const rows = db
		.select({
			id: terminalSessions.id,
			status: terminalSessions.status,
			originWorkspaceId: terminalSessions.originWorkspaceId,
			disposeRequestedAt: terminalSessions.disposeRequestedAt,
			createdAt: terminalSessions.createdAt,
		})
		.from(terminalSessions)
		.where(inArray(terminalSessions.id, ids))
		.all();
	return new Map(rows.map((row) => [row.id, row]));
}

/** A terminal still on screen, or a kill that did not happen, is retried by
 * the next sweep. */
async function suspendArchivedSession(
	deps: ArchivedWorkspaceStopDeps,
	terminalId: string,
	workspaceId: string,
	archivedAt: number,
): Promise<"suspended" | "unarchived" | "retry"> {
	const stillArchived = () =>
		isWorkspaceStillArchived(deps.db, workspaceId, archivedAt);
	const stillWanted = () =>
		stillArchived() && !isTerminalSessionAttached(terminalId);
	const suspend =
		deps.suspendSession ??
		((id: string, workspace: string, wanted: () => boolean) =>
			suspendSessionAndWait(id, deps.db, wanted, {
				workspaceId: workspace,
				eventBus: deps.eventBus,
			}));
	try {
		if (
			stillWanted() &&
			(await suspend(terminalId, workspaceId, stillWanted)).suspended
		)
			return "suspended";
	} catch (err) {
		console.warn("[archived-workspace-stop] suspend failed", {
			terminalId,
			err,
		});
	}
	return stillArchived() ? "retry" : "unarchived";
}

const archiveTeardowns = new Map<string, Promise<boolean>>();

/** Resolves once an archive teardown running for the workspace has ended. */
export async function waitForArchiveTeardown(
	workspaceId: string,
): Promise<void> {
	await archiveTeardowns.get(workspaceId);
}

interface StopPass {
	teardown: (workspaceId: string, archivedAt: number) => Promise<void>;
	chatsClosed: Map<string, number>;
}

/** Terminal ids to suspend per workspace, or null when the daemon could not
 * be listed: the terminals then wait for the next sweep. */
async function planTerminalStops(
	deps: ArchivedWorkspaceStopDeps,
	due: Map<string, number>,
	now: number,
): Promise<Map<string, string[]> | null> {
	try {
		const liveSessions = await (
			deps.listLiveSessions ?? listLiveDaemonSessions
		)();
		const rowById = loadTerminalRows(
			deps.db,
			liveSessions.map((session) => session.id),
		);
		const { suspend } = planArchivedSuspends({
			liveSessions,
			rowById,
			archivedWorkspaces: due,
			now,
			graceMs: deps.graceMs,
		});
		const byWorkspace = new Map<string, string[]>();
		for (const terminalId of suspend) {
			const workspaceId = rowById.get(terminalId)?.originWorkspaceId;
			if (!workspaceId) continue;
			byWorkspace.set(workspaceId, [
				...(byWorkspace.get(workspaceId) ?? []),
				terminalId,
			]);
		}
		return byWorkspace;
	} catch (err) {
		console.warn("[archived-workspace-stop] listing terminals failed:", err);
		return null;
	}
}

/** Returns the workspaces now fully stopped. Each workspace stops on its own,
 * so a slow teardown does not hold up the others. */
async function stopArchivedWorkspaces(
	deps: ArchivedWorkspaceStopDeps,
	pass: StopPass,
	archivedWorkspaces: Map<string, number>,
	now: number,
): Promise<string[]> {
	const graceMs = deps.graceMs ?? ARCHIVE_STOP_GRACE_MS;
	const due = new Map(
		[...archivedWorkspaces].filter(
			([, archivedAt]) => now - archivedAt >= graceMs,
		),
	);
	if (due.size === 0) return [];

	const terminalStops = await planTerminalStops(deps, due, now);
	let suspended = 0;
	const stopped: string[] = [];
	await runWithConcurrency(
		[...due],
		SUSPEND_CONCURRENCY,
		async ([workspaceId, archivedAt]) => {
			await pass.teardown(workspaceId, archivedAt);
			let terminalsDone = terminalStops !== null;
			for (const terminalId of terminalStops?.get(workspaceId) ?? []) {
				const outcome = await suspendArchivedSession(
					deps,
					terminalId,
					workspaceId,
					archivedAt,
				);
				if (outcome === "suspended") suspended += 1;
				else terminalsDone = false;
			}
			if (!isWorkspaceStillArchived(deps.db, workspaceId, archivedAt)) return;
			if (pass.chatsClosed.get(workspaceId) !== archivedAt) {
				try {
					await deps.closeChats(workspaceId);
					pass.chatsClosed.set(workspaceId, archivedAt);
				} catch (err) {
					console.warn("[archived-workspace-stop] closing chats failed", {
						workspaceId,
						err,
					});
					return;
				}
			}
			if (terminalsDone) stopped.push(workspaceId);
		},
	);
	if (suspended > 0) {
		console.log(
			"[archived-workspace-stop] suspended terminals of archived workspaces (count):",
			suspended,
		);
	}
	return stopped;
}

/**
 * Archive is a delete that waits. One grace after a user archive, the
 * workspace's teardown runs and its terminals (restorable) and chats stop;
 * the worktree stays until the retention cleanup. Unarchive after a teardown
 * that succeeded runs setup again. A timer per archive stops it on time; a
 * sweep at start and every few minutes covers archives from before a restart
 * and retries what did not finish. Each archive is stopped, and its teardown
 * tried, once.
 */
export function startArchivedWorkspaceStop(
	deps: ArchivedWorkspaceStopDeps,
): () => void {
	const { db } = deps;
	const graceMs = deps.graceMs ?? ARCHIVE_STOP_GRACE_MS;
	const timers = new Map<string, ReturnType<typeof setTimeout>>();
	const pending = new Map<string, number>();
	const stopped = new Map<string, number>();
	const chatsClosed = new Map<string, number>();
	const teardownTried = new Map<string, number>();

	const teardownRan = (workspaceId: string) =>
		db
			.select({ teardownRanAt: workspaces.teardownRanAt })
			.from(workspaces)
			.where(eq(workspaces.id, workspaceId))
			.get()?.teardownRanAt != null;

	const teardown = async (workspaceId: string, archivedAt: number) => {
		await waitForArchiveTeardown(workspaceId);
		if (teardownTried.get(workspaceId) === archivedAt) return;
		if (teardownRan(workspaceId)) return;
		if (!isWorkspaceStillArchived(db, workspaceId, archivedAt)) return;
		const runTeardown = await deps.resolveTeardown?.(workspaceId);
		if (!runTeardown || archiveTeardowns.has(workspaceId)) return;
		if (!isWorkspaceStillArchived(db, workspaceId, archivedAt)) return;
		teardownTried.set(workspaceId, archivedAt);
		const running = runTeardown().catch((err) => {
			console.warn("[archived-workspace-stop] teardown failed", {
				workspaceId,
				err,
			});
			return false;
		});
		archiveTeardowns.set(workspaceId, running);
		try {
			if (await running) {
				db.update(workspaces)
					.set({ teardownRanAt: Date.now() })
					.where(eq(workspaces.id, workspaceId))
					.run();
			}
		} finally {
			if (archiveTeardowns.get(workspaceId) === running)
				archiveTeardowns.delete(workspaceId);
		}
	};

	const restore = async (workspaceId: string) => {
		await waitForArchiveTeardown(workspaceId);
		const cleared = db
			.update(workspaces)
			.set({ teardownRanAt: null })
			.where(
				and(
					eq(workspaces.id, workspaceId),
					isNull(workspaces.archivedAt),
					isNotNull(workspaces.teardownRanAt),
				),
			)
			.returning({ id: workspaces.id })
			.all();
		if (cleared.length === 0) return;
		await deps.runSetup?.(workspaceId);
	};
	const startRestore = (workspaceId: string) => {
		void restore(workspaceId).catch((err) => {
			console.warn("[archived-workspace-stop] setup after restore failed", {
				workspaceId,
				err,
			});
		});
	};

	const run = async (batch: Map<string, number>, now: number) => {
		for (const [id, archivedAt] of batch) pending.set(id, archivedAt);
		let stoppedNow: string[] = [];
		try {
			stoppedNow = await stopArchivedWorkspaces(
				deps,
				{ teardown, chatsClosed },
				batch,
				now,
			);
		} catch (err) {
			console.warn("[archived-workspace-stop] stop failed:", err);
		}
		for (const [id, archivedAt] of batch) {
			if (pending.get(id) !== archivedAt) continue;
			pending.delete(id);
			if (stoppedNow.includes(id)) stopped.set(id, archivedAt);
		}
		if (stoppedNow.length > 0) deps.onStopped?.();
	};

	const clearTimer = (workspaceId: string) => {
		clearTimeout(timers.get(workspaceId));
		timers.delete(workspaceId);
	};
	const cancelStop = (workspaceId: string) => {
		clearTimer(workspaceId);
		pending.delete(workspaceId);
	};
	const forget = (workspaceId: string) => {
		cancelStop(workspaceId);
		stopped.delete(workspaceId);
		chatsClosed.delete(workspaceId);
	};
	const isHandled = (workspaceId: string, archivedAt: number) =>
		pending.get(workspaceId) === archivedAt ||
		stopped.get(workspaceId) === archivedAt;
	const schedule = (workspaceId: string, archivedAt: number) => {
		if (isHandled(workspaceId, archivedAt)) return;
		forget(workspaceId);
		pending.set(workspaceId, archivedAt);
		const dueAt = archivedAt + graceMs;
		const timer = setTimeout(
			() => {
				timers.delete(workspaceId);
				void run(
					new Map([[workspaceId, archivedAt]]),
					Math.max(Date.now(), dueAt),
				);
			},
			Math.max(0, dueAt - Date.now()),
		);
		timer.unref?.();
		timers.set(workspaceId, timer);
	};

	const unsubscribe = deps.eventBus?.onWorkspaceChanged(
		({ workspaceId, workspace }) => {
			if (workspace?.archivedAt != null && isUserArchived(workspace)) {
				schedule(workspaceId, workspace.archivedAt);
				return;
			}
			// A delete that fails puts the same, already stopped archive back.
			if (!workspace) {
				cancelStop(workspaceId);
				return;
			}
			forget(workspaceId);
			if (workspace.archivedAt == null) startRestore(workspaceId);
		},
	);

	let sweeping = false;
	const planSweep = () => {
		const restored = db
			.select({ id: workspaces.id })
			.from(workspaces)
			.where(
				and(isNull(workspaces.archivedAt), isNotNull(workspaces.teardownRanAt)),
			)
			.all();
		for (const { id } of restored) startRestore(id);
		const archived = loadArchivedWorkspaces(db);
		for (const marks of [stopped, chatsClosed]) {
			for (const id of [...marks.keys()]) {
				if (!archived.has(id)) marks.delete(id);
			}
		}
		const now = Date.now();
		const due = new Map<string, number>();
		for (const [id, archivedAt] of archived) {
			if (isHandled(id, archivedAt)) continue;
			if (now - archivedAt < graceMs) {
				schedule(id, archivedAt);
				continue;
			}
			clearTimer(id);
			due.set(id, archivedAt);
		}
		return { due, now };
	};
	const sweep = () => {
		if (sweeping) return;
		let planned: ReturnType<typeof planSweep>;
		try {
			planned = planSweep();
		} catch (err) {
			console.warn("[archived-workspace-stop] sweep failed:", err);
			return;
		}
		sweeping = true;
		void run(planned.due, planned.now).finally(() => {
			sweeping = false;
		});
	};
	sweep();
	const interval = setInterval(
		sweep,
		deps.sweepIntervalMs ?? ARCHIVE_STOP_SWEEP_INTERVAL_MS,
	);
	interval.unref?.();

	return () => {
		clearInterval(interval);
		for (const timer of timers.values()) clearTimeout(timer);
		timers.clear();
		pending.clear();
		stopped.clear();
		unsubscribe?.();
	};
}
