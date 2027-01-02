import type {
	EventBusHandle,
	WorkspaceSnapshotPayload,
} from "@superset/workspace-client";

export const WORKSPACE_ARCHIVE_GRACE_MS = 60_000;

export type ArchiveState = Pick<
	WorkspaceSnapshotPayload,
	"archivedAt" | "archiveReason"
>;

interface WatchWorkspaceArchiveOptions {
	onWorkspaceChanged: (
		listener: (workspace: ArchiveState | null) => void,
	) => () => void;
	connection: Pick<
		EventBusHandle,
		"getConnectionStatus" | "subscribeConnectionStatus"
	>;
	readWorkspace: () => Promise<ArchiveState>;
	destroy: () => void;
	now?: () => number;
	setTimer?: (callback: () => void, delayMs: number) => () => void;
}

function userArchivedAt(workspace: ArchiveState | null): number | null {
	return workspace?.archiveReason === "user" ? workspace.archivedAt : null;
}

function startTimer(callback: () => void, delayMs: number): () => void {
	const timer = setTimeout(callback, delayMs);
	return () => clearTimeout(timer);
}

export function watchWorkspaceArchive({
	onWorkspaceChanged,
	connection,
	readWorkspace,
	destroy,
	now = Date.now,
	setTimer = startTimer,
}: WatchWorkspaceArchiveOptions): () => void {
	let cancelTimer: (() => void) | null = null;
	let generation = 0;
	let stopped = false;
	let open = connection.getConnectionStatus().state === "open";

	const clearTimer = () => {
		cancelTimer?.();
		cancelTimer = null;
	};

	const apply = (workspace: ArchiveState | null) => {
		clearTimer();
		const archivedAt = userArchivedAt(workspace);
		if (archivedAt === null) return;
		const delayMs = archivedAt + WORKSPACE_ARCHIVE_GRACE_MS - now();
		if (delayMs <= 0) {
			destroy();
			return;
		}
		cancelTimer = setTimer(() => {
			cancelTimer = null;
			destroy();
		}, delayMs);
	};

	const stopChanges = onWorkspaceChanged((workspace) => {
		generation++;
		apply(workspace);
	});

	const stopStatus = connection.subscribeConnectionStatus(({ state }) => {
		const reopened = state === "open" && !open;
		open = state === "open";
		if (!reopened) return;
		const readGeneration = ++generation;
		readWorkspace().then(
			(workspace) => {
				if (!stopped && readGeneration === generation) apply(workspace);
			},
			(error) => {
				console.warn(
					"[browser-archive-cleanup] archive state read failed:",
					error,
				);
			},
		);
	});

	return () => {
		stopped = true;
		stopChanges();
		stopStatus();
		clearTimer();
	};
}
