export interface WorkspaceWatch {
	hostId: string;
	url: string | null;
	stop?: () => void;
}

type WatchHost = Omit<WorkspaceWatch, "stop">;

function stopGoneWatches(
	watches: Map<string, WorkspaceWatch>,
	workspaceIds: Set<string>,
): void {
	for (const [id, current] of watches) {
		if (workspaceIds.has(id)) continue;
		current.stop?.();
		watches.delete(id);
	}
}

function isSameHost(previous: WorkspaceWatch | undefined, host: WatchHost) {
	return previous?.url === host.url && previous.hostId === host.hostId;
}

export function syncWorkspaceWatches(
	watches: Map<string, WorkspaceWatch>,
	workspaceIds: Set<string>,
	resolveHost: (
		workspaceId: string,
		previousHostId: string | undefined,
	) => WatchHost | null,
	watch: (url: string, workspaceId: string) => () => void,
): void {
	stopGoneWatches(watches, workspaceIds);
	for (const id of workspaceIds) {
		const previous = watches.get(id);
		const host = resolveHost(id, previous?.hostId);
		if (!host || isSameHost(previous, host)) continue;
		previous?.stop?.();
		const stop = host.url ? watch(host.url, id) : undefined;
		watches.set(id, { ...host, stop });
	}
}
