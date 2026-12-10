import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { PortForward } from "shared/types";
import { portForwardId } from "shared/types";
import type { DashboardSidebarPort } from "../../hooks/useDashboardSidebarPortsData";
import { portForwardClientId } from "../../utils/portForwardClientId";

const PortForwardsContext = createContext<Map<string, PortForward> | null>(
	null,
);
const PortForwardsLoadedContext = createContext(false);
const PortForwardGetterContext = createContext<
	(id: string) => PortForward | null
>(() => null);

/** Mirrors the main process's port-forward list; one subscription per window. */
export function PortForwardsProvider({ children }: { children: ReactNode }) {
	const [forwards, setForwards] = useState<PortForward[] | null>(null);
	// clientId ties this window's subscription lifetime to its wanted
	// forwards in main: window closes -> subscription tears down -> released.
	electronTrpc.portForwards.subscribe.useSubscription(
		{ clientId: portForwardClientId },
		{ onData: setForwards },
	);
	const byId = useMemo(
		() => new Map((forwards ?? []).map((f) => [f.id, f])),
		[forwards],
	);
	const latestById = useRef(byId);
	useEffect(() => {
		latestById.current = byId;
	}, [byId]);
	const getForward = useCallback(
		(id: string) => latestById.current.get(id) ?? null,
		[],
	);
	return (
		<PortForwardsLoadedContext.Provider value={forwards !== null}>
			<PortForwardGetterContext.Provider value={getForward}>
				<PortForwardsContext.Provider value={byId}>
					{children}
				</PortForwardsContext.Provider>
			</PortForwardGetterContext.Provider>
		</PortForwardsLoadedContext.Provider>
	);
}

export function usePortForwardsLoaded(): boolean {
	return useContext(PortForwardsLoadedContext);
}

/** Reads the list when called, so a callback that outlives its component sees the current forward. */
export function usePortForwardGetter(): (id: string) => PortForward | null {
	return useContext(PortForwardGetterContext);
}

/** Finds the forward for any sidebar port, or null when none runs for it. */
export function usePortForwardLookup(): (
	port: Pick<
		DashboardSidebarPort,
		"hostType" | "hostUrl" | "workspaceId" | "port"
	>,
) => PortForward | null {
	const byId = useContext(PortForwardsContext);
	return (port) => {
		if (!byId || port.hostType === "local-device") return null;
		return (
			byId.get(
				portForwardId({
					hostUrl: port.hostUrl,
					workspaceId: port.workspaceId,
					remotePort: port.port,
				}),
			) ?? null
		);
	};
}

/** The forward for a sidebar port row, or null when none runs for it. */
export function usePortForward(port: DashboardSidebarPort): PortForward | null {
	return usePortForwardLookup()(port);
}

export function useExplicitForwards(workspaceId: string): PortForward[] {
	const byId = useContext(PortForwardsContext);
	return useMemo(
		() =>
			Array.from(byId?.values() ?? []).filter(
				(forward) =>
					forward.explicit && forward.target.workspaceId === workspaceId,
			),
		[byId, workspaceId],
	);
}
