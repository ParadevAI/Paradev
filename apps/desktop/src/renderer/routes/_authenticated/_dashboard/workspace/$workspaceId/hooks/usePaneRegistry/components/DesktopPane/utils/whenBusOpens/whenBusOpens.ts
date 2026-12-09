import type { EventBusHandle } from "@superset/workspace-client";

/** Calls `onOpen` each time the bus opens after it was not open, holding it meanwhile. */
export function whenBusOpens(
	bus: Pick<
		EventBusHandle,
		"getConnectionStatus" | "subscribeConnectionStatus" | "retain"
	>,
	onOpen: () => void,
): () => void {
	let state = bus.getConnectionStatus().state;
	const unsubscribe = bus.subscribeConnectionStatus((status) => {
		const opened = status.state === "open" && state !== "open";
		state = status.state;
		if (opened) onOpen();
	});
	const release = bus.retain();
	return () => {
		unsubscribe();
		release();
	};
}
