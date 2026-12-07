import type { EventBusHandle } from "@superset/workspace-client";

/**
 * Calls `onReconnect` each time the host's event bus opens again after it was
 * down. Events sent while it was down are lost, so callers refetch here.
 */
export function onHostReconnect(
	bus: Pick<
		EventBusHandle,
		"getConnectionStatus" | "subscribeConnectionStatus"
	>,
	onReconnect: () => void,
): () => void {
	let state = bus.getConnectionStatus().state;
	return bus.subscribeConnectionStatus((status) => {
		const opened = status.state === "open" && state !== "open";
		state = status.state;
		if (opened) onReconnect();
	});
}
