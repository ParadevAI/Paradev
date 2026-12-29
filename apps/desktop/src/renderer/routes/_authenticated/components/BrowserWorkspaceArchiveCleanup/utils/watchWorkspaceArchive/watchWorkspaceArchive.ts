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

export function watchWorkspaceArchive(
	_options: WatchWorkspaceArchiveOptions,
): () => void {
	return () => {};
}
