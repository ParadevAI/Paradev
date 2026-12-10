import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useWorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { getHostEventBus } from "renderer/lib/host-event-bus";

/** A cloud box answers once its event bus is open; undefined for other hosts. */
export function useSandboxHostReady(workspaceId: string): boolean | undefined {
	const target = useWorkspaceHostTarget(workspaceId);
	const url =
		target.status === "ready" && target.kind === "sandbox" ? target.url : null;
	const bus = useMemo(() => (url ? getHostEventBus(url) : null), [url]);
	return useSyncExternalStore(
		useCallback(
			(onChange: () => void) =>
				bus ? bus.subscribeConnectionStatus(onChange) : () => {},
			[bus],
		),
		() => (bus ? bus.getConnectionStatus().state === "open" : undefined),
	);
}
