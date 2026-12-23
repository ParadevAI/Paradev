import type { EventBusHandle } from "@superset/workspace-client";

type ReconnectBus = Pick<
	EventBusHandle,
	"getConnectionStatus" | "subscribeConnectionStatus"
>;

/**
 * Calls `onReconnect` for every workspace of a host each time that host's
 * event bus opens after it was not open. Events sent while it was not open are
 * lost, so callers refetch here. The first open counts too: the first fetch
 * can finish before the bus opens.
 */
export function onHostReconnect(
	targets: ReadonlyArray<{ workspaceId: string; hostUrl: string | null }>,
	getBus: (hostUrl: string) => ReconnectBus,
	onReconnect: (workspaceId: string) => void,
): () => void {
	const workspaceIdsByHostUrl = new Map<string, string[]>();
	for (const { workspaceId, hostUrl } of targets) {
		if (!hostUrl) continue;
		const workspaceIds = workspaceIdsByHostUrl.get(hostUrl);
		if (workspaceIds) workspaceIds.push(workspaceId);
		else workspaceIdsByHostUrl.set(hostUrl, [workspaceId]);
	}
	const cleanups = [...workspaceIdsByHostUrl].map(([hostUrl, workspaceIds]) => {
		const bus = getBus(hostUrl);
		let state = bus.getConnectionStatus().state;
		return bus.subscribeConnectionStatus((status) => {
			const opened = status.state === "open" && state !== "open";
			state = status.state;
			if (!opened) return;
			for (const workspaceId of workspaceIds) onReconnect(workspaceId);
		});
	});
	return () => {
		for (const cleanup of cleanups) cleanup();
	};
}
