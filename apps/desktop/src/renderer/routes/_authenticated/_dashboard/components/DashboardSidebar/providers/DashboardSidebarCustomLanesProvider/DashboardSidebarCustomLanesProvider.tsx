import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { SidebarLaneKey } from "renderer/stores/sidebar-lane-order";
import {
	type CustomLanePosition,
	hasEveryLane,
	laneIdByItemKey,
	type SidebarCustomLane,
} from "../../utils/customLanes";
import { CustomLaneDialog } from "./components/CustomLaneDialog";
import {
	type SidebarItemLookup,
	useSidebarCustomLanes,
} from "./hooks/useSidebarCustomLanes";

interface CreateLaneOptions {
	/** Items the new lane takes. */
	itemKeys?: readonly string[];
	/** The new lane goes just above this one; Sessions when not given. */
	above?: SidebarLaneKey;
}

interface DashboardSidebarCustomLanesValue {
	lanes: SidebarCustomLane[];
	laneIdByItemKey: ReadonlyMap<string, string>;
	/** False at the lane limit. */
	canCreateLane: boolean;
	/** Opens the name dialog. */
	requestCreateLane: (options?: CreateLaneOptions) => void;
	requestRenameLane: (laneId: string) => void;
	removeLane: (laneId: string) => void;
	toggleLaneCollapsed: (laneId: string) => void;
	/** Files the items in the lane, or takes them out of theirs when null. */
	placeItems: (
		keys: readonly string[],
		laneId: string | null,
		position?: CustomLanePosition,
	) => void;
	syncItemLookup: (lookup: SidebarItemLookup) => void;
}

type DialogRequest =
	| {
			type: "create";
			key: string;
			itemKeys: readonly string[];
			above: SidebarLaneKey;
	  }
	| { type: "rename"; key: string; laneId: string; name: string };

const EMPTY_LOOKUP: SidebarItemLookup = {
	itemKeys: new Set(),
	pinnedProjectIds: new Map(),
};

const DashboardSidebarCustomLanesContext =
	createContext<DashboardSidebarCustomLanesValue | null>(null);

/** Owns the user-made sidebar lanes ("Section" in the UI) and their name dialog. */
export function DashboardSidebarCustomLanesProvider({
	children,
}: {
	children: ReactNode;
}) {
	const lookupRef = useRef(EMPTY_LOOKUP);
	const syncItemLookup = useCallback((lookup: SidebarItemLookup) => {
		lookupRef.current = lookup;
	}, []);
	const {
		lanes,
		canCreateLane,
		createLane,
		renameLane,
		removeLane,
		toggleLaneCollapsed,
		placeItems,
	} = useSidebarCustomLanes(lookupRef);
	const [request, setRequest] = useState<DialogRequest | null>(null);

	// Opened a tick late: the menu that asks for the dialog moves focus as it
	// closes, which would dismiss a dialog opened in the same tick.
	const openDialog = useCallback((next: DialogRequest) => {
		setTimeout(() => setRequest(next), 0);
	}, []);
	const requestCreateLane = useCallback(
		(options: CreateLaneOptions = {}) => {
			openDialog({
				type: "create",
				key: crypto.randomUUID(),
				itemKeys: options.itemKeys ?? [],
				above: options.above ?? "sessions",
			});
		},
		[openDialog],
	);
	const requestRenameLane = useCallback(
		(laneId: string) => {
			const lane = lanes.find((item) => item.id === laneId);
			if (!lane) return;
			openDialog({
				type: "rename",
				key: crypto.randomUUID(),
				laneId,
				name: lane.name,
			});
		},
		[lanes, openDialog],
	);

	const handleSubmit = (name: string) => {
		if (request?.type === "rename") {
			renameLane(request.laneId, name);
		} else if (request?.type === "create") {
			createLane(name, { itemKeys: request.itemKeys, above: request.above });
		}
		setRequest(null);
	};

	const isRenamedLaneGone =
		request?.type === "rename" && !hasEveryLane([request.laneId], lanes);
	const openRequest = isRenamedLaneGone ? null : request;

	const laneIds = useMemo(() => laneIdByItemKey(lanes), [lanes]);
	const value = useMemo(
		() => ({
			lanes,
			laneIdByItemKey: laneIds,
			canCreateLane,
			requestCreateLane,
			requestRenameLane,
			removeLane,
			toggleLaneCollapsed,
			placeItems,
			syncItemLookup,
		}),
		[
			lanes,
			laneIds,
			canCreateLane,
			requestCreateLane,
			requestRenameLane,
			removeLane,
			toggleLaneCollapsed,
			placeItems,
			syncItemLookup,
		],
	);

	return (
		<DashboardSidebarCustomLanesContext.Provider value={value}>
			{children}
			<CustomLaneDialog
				request={
					openRequest && {
						key: openRequest.key,
						initialName:
							openRequest.type === "rename" ? openRequest.name : null,
					}
				}
				onOpenChange={(open) => {
					if (!open) setRequest(null);
				}}
				onSubmit={handleSubmit}
			/>
		</DashboardSidebarCustomLanesContext.Provider>
	);
}

export function useDashboardSidebarCustomLanes(): DashboardSidebarCustomLanesValue {
	const value = useContext(DashboardSidebarCustomLanesContext);
	if (!value) {
		throw new Error(
			"useDashboardSidebarCustomLanes must be used within DashboardSidebarCustomLanesProvider",
		);
	}
	return value;
}

/** Keeps the provider's view of the sidebar's items current for its writes. */
export function useSyncSidebarItemLookup(lookup: SidebarItemLookup): void {
	const { syncItemLookup } = useDashboardSidebarCustomLanes();
	useLayoutEffect(() => {
		syncItemLookup(lookup);
	}, [syncItemLookup, lookup]);
}
