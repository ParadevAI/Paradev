import {
	type HostWorkspaceRow,
	isUserArchivedWorkspace,
} from "../../useHostWorkspaces.utils";

export const WORKSPACE_REMOVAL_GRACE_MS = 5_000;
export const WORKSPACE_ARCHIVE_GRACE_MS = 60_000;

/**
 * The `workspace.list` query key of one host target. Callers never pass a
 * sandbox target (`isSandbox`), nor its rows or events: the removal rule
 * skips sandboxes completely.
 */
export interface RemovalTrackerTarget {
	organizationId: string;
	machineId: string;
}

export type WorkspaceArchiveFields = Pick<
	HostWorkspaceRow,
	"archivedAt" | "archiveReason"
>;

export type RemovalTrackerAnswerRow = Pick<HostWorkspaceRow, "id"> &
	WorkspaceArchiveFields;

export interface RemovalTrackerEvent {
	eventType: "created" | "updated" | "deleted";
	/** Absent archive fields (an older host) keep the last known state. */
	workspace: Partial<WorkspaceArchiveFields> | null;
}

export interface WorkspaceRemoval {
	workspaceId: string;
	organizationId: string;
	kind: "removed" | "archived";
}

export interface RemovalTrackerTimer {
	setTimeout(callback: () => void, delayMs: number): unknown;
	clearTimeout(handle: unknown): void;
}

const realTimer: RemovalTrackerTimer = {
	setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
	clearTimeout: (handle) =>
		clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface WorkspaceRemovalTracker {
	/** A successful `queryFn` answer. Failed refetches are never passed in. */
	applyAnswer(
		target: RemovalTrackerTarget,
		rows: readonly RemovalTrackerAnswerRow[],
	): void;
	/** A host `workspace:changed` event. Local cache writes are never passed in. */
	applyEvent(
		target: RemovalTrackerTarget,
		workspaceId: string,
		event: RemovalTrackerEvent,
	): void;
	/** The cached rows the UI shows before the first answer. Confirms nothing. */
	applySnapshot(
		target: RemovalTrackerTarget,
		rows: readonly RemovalTrackerAnswerRow[],
	): void;
	dispose(): void;
}

interface TrackedWorkspace {
	workspaceId: string;
	organizationId: string;
	machineId: string;
	confirmed: boolean;
	archived: boolean;
	/** Shown live from a snapshot and not yet confirmed. */
	shownLive: boolean;
	removedReported: boolean;
	removal: { handle: unknown } | null;
	/** `due`: the archive deadline passed while a removal was pending. */
	archive: { handle: unknown; due: boolean } | null;
}

const isListed = (tracked: TrackedWorkspace | undefined) =>
	tracked?.confirmed === true && !tracked.removal;

/**
 * Removal precedence: a deletion (event or answer) reports `removed` after
 * the grace, also after an `archived` report, so terminals are released; a
 * pending archive waits behind it and is dropped when it reports. A
 * `created`/`updated` event, or an answer listing the id, cancels a pending
 * deletion; if it lists the id user-archived, a waiting archive resumes, or
 * a live id reports `archived`, and if it lists it live, a pending archive is
 * cancelled. An id first seen already archived is a baseline, not an archive,
 * unless a snapshot showed it live.
 * An answer that drops every one of two or more listed ids removes nothing
 * and confirms none of its rows, but still cancels the deletions it lists
 * and takes their archived state as above.
 * A deletion never removes an id that another machine lists; it only drops
 * this machine's confirmation, so the last machine to drop it reports it.
 */
export function createWorkspaceRemovalTracker({
	onRemoval,
	timer = realTimer,
	graceMs = WORKSPACE_REMOVAL_GRACE_MS,
	archiveGraceMs = WORKSPACE_ARCHIVE_GRACE_MS,
}: {
	onRemoval: (removal: WorkspaceRemoval) => void;
	timer?: RemovalTrackerTimer;
	graceMs?: number;
	archiveGraceMs?: number;
}): WorkspaceRemovalTracker {
	const keys = new Map<string, Map<string, TrackedWorkspace>>();

	const workspacesOf = (target: RemovalTrackerTarget) => {
		const key = JSON.stringify([target.organizationId, target.machineId]);
		let workspaces = keys.get(key);
		if (!workspaces) {
			workspaces = new Map();
			keys.set(key, workspaces);
		}
		return workspaces;
	};

	const listedByAnotherMachine = ({
		machineId,
		workspaceId,
	}: TrackedWorkspace) => {
		for (const workspaces of keys.values()) {
			const tracked = workspaces.get(workspaceId);
			if (isListed(tracked) && tracked?.machineId !== machineId) {
				return true;
			}
		}
		return false;
	};

	const trackedIn = (
		workspaces: Map<string, TrackedWorkspace>,
		target: RemovalTrackerTarget,
		workspaceId: string,
	) => {
		let tracked = workspaces.get(workspaceId);
		if (!tracked) {
			tracked = {
				workspaceId,
				organizationId: target.organizationId,
				machineId: target.machineId,
				confirmed: false,
				archived: false,
				shownLive: false,
				removedReported: false,
				removal: null,
				archive: null,
			};
			workspaces.set(workspaceId, tracked);
		}
		return tracked;
	};

	const cancelRemoval = (tracked: TrackedWorkspace) => {
		if (!tracked.removal) return;
		timer.clearTimeout(tracked.removal.handle);
		tracked.removal = null;
	};

	const cancelArchive = (tracked: TrackedWorkspace) => {
		if (!tracked.archive) return;
		if (!tracked.archive.due) timer.clearTimeout(tracked.archive.handle);
		tracked.archive = null;
	};

	const cancelPending = (tracked: TrackedWorkspace) => {
		cancelRemoval(tracked);
		cancelArchive(tracked);
	};

	const reportArchived = (tracked: TrackedWorkspace) => {
		tracked.archive = null;
		const { workspaceId, organizationId } = tracked;
		onRemoval({ workspaceId, organizationId, kind: "archived" });
	};

	const scheduleRemoval = (tracked: TrackedWorkspace) => {
		const handle = timer.setTimeout(() => {
			tracked.removal = null;
			cancelArchive(tracked);
			tracked.confirmed = false;
			if (listedByAnotherMachine(tracked)) return;
			tracked.removedReported = true;
			const { workspaceId, organizationId } = tracked;
			onRemoval({ workspaceId, organizationId, kind: "removed" });
		}, graceMs);
		tracked.removal = { handle };
	};

	const scheduleArchive = (tracked: TrackedWorkspace) => {
		const handle = timer.setTimeout(() => {
			if (tracked.removal && tracked.archive) tracked.archive.due = true;
			else reportArchived(tracked);
		}, archiveGraceMs);
		tracked.archive = { handle, due: false };
	};

	const markDeleted = (tracked: TrackedWorkspace) => {
		if (listedByAnotherMachine(tracked)) {
			cancelPending(tracked);
			tracked.confirmed = false;
			return;
		}
		if (tracked.removedReported || tracked.removal) return;
		scheduleRemoval(tracked);
	};

	/** Cancels a pending removal; a still-archived id resumes its archive. */
	const revive = (tracked: TrackedWorkspace, archived: boolean) => {
		cancelRemoval(tracked);
		if (!archived) cancelArchive(tracked);
		else if (tracked.archive?.due) reportArchived(tracked);
	};

	const reviveWithArchiveState = (
		tracked: TrackedWorkspace,
		archived: boolean,
	) => {
		revive(tracked, archived);
		const wasLive = tracked.confirmed ? !tracked.archived : tracked.shownLive;
		if (archived && wasLive) scheduleArchive(tracked);
		tracked.archived = archived;
	};

	const markPresent = (tracked: TrackedWorkspace, archived: boolean) => {
		reviveWithArchiveState(tracked, archived);
		tracked.confirmed = true;
		tracked.shownLive = false;
		tracked.removedReported = false;
	};

	/** Null when the answer drops every one of two or more confirmed ids. */
	const droppedByAnswer = (
		workspaces: Map<string, TrackedWorkspace>,
		rows: readonly RemovalTrackerAnswerRow[],
	) => {
		const listed = new Set(rows.map((row) => row.id));
		const confirmed = [...workspaces].filter(([, t]) => isListed(t));
		const dropped = confirmed.filter(([id]) => !listed.has(id));
		const dropsEveryone =
			confirmed.length >= 2 && dropped.length === confirmed.length;
		return dropsEveryone ? null : dropped;
	};

	return {
		applyAnswer(target, rows) {
			const workspaces = workspacesOf(target);
			const dropped = droppedByAnswer(workspaces, rows);
			if (!dropped) {
				for (const row of rows) {
					const tracked = workspaces.get(row.id);
					if (tracked?.removal) {
						reviveWithArchiveState(tracked, isUserArchivedWorkspace(row));
					}
				}
				return;
			}
			for (const [, tracked] of dropped) markDeleted(tracked);
			for (const row of rows) {
				markPresent(
					trackedIn(workspaces, target, row.id),
					isUserArchivedWorkspace(row),
				);
			}
		},

		applyEvent(target, workspaceId, event) {
			const tracked = trackedIn(workspacesOf(target), target, workspaceId);
			if (event.eventType === "deleted") {
				markDeleted(tracked);
				return;
			}
			const snapshot = event.workspace;
			const archived =
				snapshot?.archivedAt !== undefined
					? isUserArchivedWorkspace({
							archivedAt: snapshot.archivedAt,
							archiveReason: snapshot.archiveReason ?? null,
						})
					: tracked.archived;
			markPresent(tracked, archived);
		},

		applySnapshot(target, rows) {
			const workspaces = workspacesOf(target);
			for (const row of rows) {
				const tracked = trackedIn(workspaces, target, row.id);
				if (!tracked.confirmed) {
					tracked.shownLive = !isUserArchivedWorkspace(row);
				}
			}
		},

		dispose() {
			for (const workspaces of keys.values()) {
				for (const tracked of workspaces.values()) cancelPending(tracked);
			}
			keys.clear();
		},
	};
}
