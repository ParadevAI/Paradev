import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Fragment, type ReactNode, useCallback, useMemo } from "react";
import {
	customLaneIdOf,
	customLaneKey,
	resolveSidebarLaneOrder,
	type SidebarLaneKey,
	useSidebarLaneOrderStore,
} from "renderer/stores/sidebar-lane-order";
import { usePinnedPages } from "../../hooks/usePinnedPages";
import { laneId } from "../../hooks/useSidebarDnd";
import type {
	DashboardSidebarCustomLane,
	DashboardSidebarPinnedWorkspace,
} from "../../types";
import { DashboardSidebarPinnedSection } from "../DashboardSidebarPinnedSection";
import { SortableSidebarLane } from "../SortableSidebarLane";
import { PinnedFloatingDropZone } from "./components/PinnedFloatingDropZone";
import { useLaneDragAlignment } from "./hooks/useLaneDragAlignment";
import { usePinnedLaneLayout } from "./hooks/usePinnedLaneLayout";

interface DashboardSidebarLaneListProps {
	isCollapsed: boolean;
	isDragDisabled: boolean;
	pinnedWorkspaces: DashboardSidebarPinnedWorkspace[];
	hasProjects: boolean;
	hasSessions: boolean;
	projectsLane: ReactNode;
	sessionsLane: ReactNode;
	customLanes: DashboardSidebarCustomLane[];
	renderCustomLane: (lane: DashboardSidebarCustomLane) => ReactNode;
	onWorkspaceHover: (workspaceId: string) => void | Promise<void>;
}

/**
 * The built-in lanes and the user-made ones, in the stored order. The
 * collapsed rail has no lane chrome, so it stacks the lanes that have rows
 * with a divider between.
 */
export function DashboardSidebarLaneList({
	isCollapsed,
	isDragDisabled,
	pinnedWorkspaces,
	hasProjects,
	hasSessions,
	projectsLane,
	sessionsLane,
	customLanes,
	renderCustomLane,
	onWorkspaceHover,
}: DashboardSidebarLaneListProps) {
	const storedOrder = useSidebarLaneOrderStore((state) => state.order);
	const customLaneKeys = useMemo(
		() => customLanes.map((lane) => customLaneKey(lane.id)),
		[customLanes],
	);
	const order = useMemo(
		() => resolveSidebarLaneOrder(storedOrder, customLaneKeys),
		[storedOrder, customLaneKeys],
	);
	const { pinnedPages, setFavorite } = usePinnedPages();
	const pinnedLayout = usePinnedLaneLayout(pinnedPages.length > 0);
	const listRef = useLaneDragAlignment();
	const customLanesById = new Map(customLanes.map((lane) => [lane.id, lane]));
	const customLaneOf = (lane: SidebarLaneKey) =>
		customLanesById.get(customLaneIdOf(lane) ?? "");

	const renderLane = (lane: SidebarLaneKey): ReactNode => {
		if (lane === "workspaces") return projectsLane;
		if (lane === "sessions") return sessionsLane;
		if (lane === "pinned") {
			return (
				<DashboardSidebarPinnedSection
					pinnedWorkspaces={pinnedWorkspaces}
					pinnedPages={pinnedPages}
					showsPinnedPages={pinnedLayout.showsPinnedPages}
					showsDropZone={pinnedLayout.showsInlineDropZone}
					isCollapsed={isCollapsed}
					onUnpinPage={(pageId) => setFavorite(pageId, false)}
					onWorkspaceHover={onWorkspaceHover}
				/>
			);
		}
		const customLane = customLaneOf(lane);
		return customLane ? renderCustomLane(customLane) : null;
	};

	const mountedLanes = useMemo(
		() =>
			order.filter((lane) => lane !== "pinned" || pinnedLayout.isLaneMounted),
		[order, pinnedLayout.isLaneMounted],
	);
	const moveLane = useCallback(
		(lane: SidebarLaneKey, direction: -1 | 1) => {
			const target = mountedLanes[mountedLanes.indexOf(lane) + direction];
			if (!target) return;
			useSidebarLaneOrderStore
				.getState()
				.moveLane(lane, target, customLaneKeys);
		},
		[mountedLanes, customLaneKeys],
	);

	if (isCollapsed) {
		const hasRows = (lane: SidebarLaneKey) => {
			if (lane === "pinned") {
				return pinnedWorkspaces.length > 0 || pinnedPages.length > 0;
			}
			if (lane === "workspaces") return hasProjects;
			if (lane === "sessions") return hasSessions;
			return (customLaneOf(lane)?.items.length ?? 0) > 0;
		};
		return order.filter(hasRows).map((lane, index) => (
			<Fragment key={lane}>
				{index > 0 && <div className="mx-3 my-1 border-b border-border" />}
				{renderLane(lane)}
			</Fragment>
		));
	}

	return (
		<>
			{/* Pinned pages keep the lane mounted with no pinned workspace, so
			    the first workspace pin still needs the floating target. */}
			{pinnedLayout.isFloatingDropZone && <PinnedFloatingDropZone />}
			<SortableContext
				items={mountedLanes.map(laneId)}
				strategy={verticalListSortingStrategy}
			>
				<div ref={listRef} className="mt-3 first:mt-0">
					{mountedLanes.map((lane, index) => (
						<SortableSidebarLane
							key={lane}
							lane={lane}
							isLast={index === mountedLanes.length - 1}
							isDragDisabled={isDragDisabled}
							onMove={moveLane}
						>
							{renderLane(lane)}
						</SortableSidebarLane>
					))}
				</div>
			</SortableContext>
		</>
	);
}
