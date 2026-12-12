import { useLiveQuery } from "@tanstack/react-db";
import {
	type RefObject,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";
import { useUserPreferences } from "renderer/hooks/useUserPreferences";
import { useDashboardSidebarState } from "renderer/routes/_authenticated/hooks/useDashboardSidebarState";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { SIDEBAR_CUSTOM_LANE_LIMIT } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import {
	customLaneKey,
	type SidebarLaneKey,
	useSidebarLaneOrderStore,
} from "renderer/stores/sidebar-lane-order";
import {
	type CustomLanePosition,
	parseItemKey,
	placeItemsInLane,
	readCustomLanes,
	type SidebarCustomLane,
	withoutStaleItems,
} from "../../../../utils/customLanes";

/** What the sidebar shows right now, for the writes that need it. */
export interface SidebarItemLookup {
	/** Keys of every project and workspace the sidebar data holds. */
	itemKeys: ReadonlySet<string>;
	/** Pinned workspace id to its project id (null for a session). */
	pinnedProjectIds: ReadonlyMap<string, string | null>;
}

export function useSidebarCustomLanes(lookupRef: RefObject<SidebarItemLookup>) {
	const collections = useCollections();
	const { preferences, setSidebarCustomLanes } = useUserPreferences();
	const { setWorkspacePinned } = useDashboardSidebarState();
	const stored = preferences.sidebarProjectGroups;
	const { data: projectRows = [] } = useLiveQuery(
		(q) =>
			q
				.from({ sidebarProjects: collections.sidebarProjects })
				.select(({ sidebarProjects }) => ({
					projectId: sidebarProjects.projectId,
					groupId: sidebarProjects.groupId,
					tabOrder: sidebarProjects.tabOrder,
				})),
		[collections],
	);
	const lanes = useMemo(
		() => readCustomLanes(stored, projectRows),
		[stored, projectRows],
	);
	const lanesRef = useRef(lanes);
	useLayoutEffect(() => {
		lanesRef.current = lanes;
	});

	const write = useCallback(
		(next: SidebarCustomLane[]) => {
			const exists = (key: string) => {
				if (lookupRef.current.itemKeys.has(key)) return true;
				const item = parseItemKey(key);
				if (!item) return false;
				return item.type === "project"
					? collections.sidebarProjects.has(item.id)
					: collections.workspaceLocalState.has(item.id);
			};
			const pruned = withoutStaleItems(next, exists);
			lanesRef.current = pruned;
			setSidebarCustomLanes(pruned);
			for (const row of collections.sidebarProjects.state.values()) {
				if (row.groupId === null) continue;
				collections.sidebarProjects.update(row.projectId, (draft) => {
					draft.groupId = null;
				});
			}
		},
		[collections, lookupRef, setSidebarCustomLanes],
	);

	const placeItems = useCallback(
		(
			keys: readonly string[],
			laneId: string | null,
			position?: CustomLanePosition,
		) => {
			if (keys.length === 0) return;
			if (
				laneId === null &&
				!lanesRef.current.some((lane) =>
					lane.itemKeys.some((key) => keys.includes(key)),
				)
			) {
				return;
			}
			if (laneId !== null) {
				for (const key of keys) {
					const item = parseItemKey(key);
					if (item?.type !== "workspace") continue;
					const { pinnedProjectIds } = lookupRef.current;
					if (!pinnedProjectIds.has(item.id)) continue;
					setWorkspacePinned(
						item.id,
						pinnedProjectIds.get(item.id) ?? null,
						false,
					);
				}
			}
			write(placeItemsInLane(lanesRef.current, keys, laneId, position));
		},
		[lookupRef, setWorkspacePinned, write],
	);

	const createLane = useCallback(
		(
			name: string,
			options: { itemKeys: readonly string[]; above: SidebarLaneKey },
		) => {
			if (lanesRef.current.length >= SIDEBAR_CUSTOM_LANE_LIMIT) return;
			const id = crypto.randomUUID();
			const existing = lanesRef.current.map((lane) => customLaneKey(lane.id));
			write([
				...lanesRef.current,
				{ id, name, isCollapsed: false, itemKeys: [] },
			]);
			useSidebarLaneOrderStore
				.getState()
				.placeLaneAbove(customLaneKey(id), options.above, existing);
			placeItems(options.itemKeys, id);
		},
		[placeItems, write],
	);

	const renameLane = useCallback(
		(laneId: string, name: string) => {
			write(
				lanesRef.current.map((lane) =>
					lane.id === laneId ? { ...lane, name } : lane,
				),
			);
		},
		[write],
	);

	const toggleLaneCollapsed = useCallback(
		(laneId: string) => {
			write(
				lanesRef.current.map((lane) =>
					lane.id === laneId
						? { ...lane, isCollapsed: !lane.isCollapsed }
						: lane,
				),
			);
		},
		[write],
	);

	const removeLane = useCallback(
		(laneId: string) => {
			write(lanesRef.current.filter((lane) => lane.id !== laneId));
			useSidebarLaneOrderStore.getState().removeLane(customLaneKey(laneId));
		},
		[write],
	);

	return {
		lanes,
		canCreateLane: lanes.length < SIDEBAR_CUSTOM_LANE_LIMIT,
		createLane,
		renameLane,
		removeLane,
		toggleLaneCollapsed,
		placeItems,
	};
}
