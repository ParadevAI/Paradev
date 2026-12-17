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
	dispose(): void;
}

interface TrackedWorkspace {
	machineId: string;
	confirmed: boolean;
	archived: boolean;
	removedReported: boolean;
	pending: {
		kind: WorkspaceRemoval["kind"];
		handle: unknown;
		fromEvent: boolean;
	} | null;
}

const isListed = (tracked: TrackedWorkspace | undefined) =>
	tracked?.confirmed === true && tracked.pending?.kind !== "removed";

/**
 * Removal precedence: a deletion (event or answer) cancels a pending archive
 * and reports `removed`, also after an `archived` report, so terminals are
 * released. A `created`/`updated` event, or an answer listing the id, cancels
 * a pending deletion; if it lists a live id as user-archived, that id reports
 * `archived`. An id first seen already archived is a baseline, not an archive.
 * A deletion never removes an id that another machine lists.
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

	const listedByAnotherMachine = (machineId: string, workspaceId: string) => {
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
				machineId: target.machineId,
				confirmed: false,
				archived: false,
				removedReported: false,
				pending: null,
			};
			workspaces.set(workspaceId, tracked);
		}
		return tracked;
	};

	const cancelPending = (tracked: TrackedWorkspace) => {
		if (!tracked.pending) return;
		timer.clearTimeout(tracked.pending.handle);
		tracked.pending = null;
	};

	const reportRemoved = (tracked: TrackedWorkspace, workspaceId: string) => {
		tracked.pending = null;
		tracked.confirmed = false;
		tracked.removedReported = true;
		onRemoval({ workspaceId, kind: "removed" });
	};

	const schedule = (
		tracked: TrackedWorkspace,
		workspaceId: string,
		kind: WorkspaceRemoval["kind"],
		fromEvent: boolean,
	) => {
		const delayMs = kind === "removed" ? graceMs : archiveGraceMs;
		const handle = timer.setTimeout(() => {
			tracked.pending = null;
			if (kind === "archived") {
				onRemoval({ workspaceId, kind });
			} else if (!listedByAnotherMachine(tracked.machineId, workspaceId)) {
				reportRemoved(tracked, workspaceId);
			}
		}, delayMs);
		tracked.pending = { kind, handle, fromEvent };
	};

	const markDeleted = (tracked: TrackedWorkspace, workspaceId: string) => {
		if (tracked.removedReported || tracked.pending?.kind === "removed") return;
		cancelPending(tracked);
		schedule(tracked, workspaceId, "removed", true);
	};

	const markPresent = (
		tracked: TrackedWorkspace,
		workspaceId: string,
		archived: boolean,
		fromEvent: boolean,
	) => {
		if (tracked.pending?.kind === "removed") cancelPending(tracked);
		const wasLive = tracked.confirmed && !tracked.archived;
		if (!archived) cancelPending(tracked);
		else if (wasLive) {
			schedule(tracked, workspaceId, "archived", fromEvent);
		}
		tracked.confirmed = true;
		tracked.archived = archived;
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

	const markListed = (
		tracked: TrackedWorkspace,
		row: RemovalTrackerAnswerRow,
	) => {
		if (tracked.pending?.kind === "archived" && tracked.pending.fromEvent) {
			return;
		}
		markPresent(tracked, row.id, isUserArchivedWorkspace(row), false);
	};

	return {
		applyAnswer(target, rows) {
			const workspaces = workspacesOf(target);
			const dropped = droppedByAnswer(workspaces, rows);
			if (!dropped) return;
			for (const [workspaceId, tracked] of dropped) {
				if (listedByAnotherMachine(target.machineId, workspaceId)) continue;
				cancelPending(tracked);
				reportRemoved(tracked, workspaceId);
			}
			for (const row of rows) {
				markListed(trackedIn(workspaces, target, row.id), row);
			}
		},

		applyEvent(target, workspaceId, event) {
			const tracked = trackedIn(workspacesOf(target), target, workspaceId);
			if (event.eventType === "deleted") {
				if (listedByAnotherMachine(target.machineId, workspaceId)) return;
				markDeleted(tracked, workspaceId);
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
			markPresent(tracked, workspaceId, archived, true);
		},

		dispose() {
			for (const workspaces of keys.values()) {
				for (const tracked of workspaces.values()) cancelPending(tracked);
			}
			keys.clear();
		},
	};
}
