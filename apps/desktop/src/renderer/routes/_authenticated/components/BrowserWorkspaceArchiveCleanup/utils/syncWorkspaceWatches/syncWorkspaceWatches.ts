export interface WorkspaceWatch {
	hostId: string;
	url: string | null;
	stop?: () => void;
}

export function syncWorkspaceWatches(
	_watches: Map<string, WorkspaceWatch>,
	_workspaceIds: Set<string>,
	_resolveHost: (
		workspaceId: string,
		previousHostId: string | undefined,
	) => Omit<WorkspaceWatch, "stop"> | null,
	_watch: (url: string, workspaceId: string) => () => void,
): void {}
