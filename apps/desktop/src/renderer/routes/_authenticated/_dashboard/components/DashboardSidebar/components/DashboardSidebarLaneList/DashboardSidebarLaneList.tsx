import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Fragment, type ReactNode } from "react";
import {
	type SidebarLaneKey,
	useSidebarLaneOrderStore,
} from "renderer/stores/sidebar-lane-order";
import { usePinnedPages } from "../../hooks/usePinnedPages";
import { laneId } from "../../hooks/useSidebarDnd";
import type { DashboardSidebarPinnedWorkspace } from "../../types";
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
	onWorkspaceHover: (workspaceId: string) => void | Promise<void>;
}

/**
 * The collapsed rail has no lane chrome, so it stacks the lanes that have
 * rows with a divider between.
 */
export function DashboardSidebarLaneList({
	isCollapsed,
	isDragDisabled,
	pinnedWorkspaces,
	hasProjects,
	hasSessions,
	projectsLane,
	sessionsLane,
	onWorkspaceHover,
}: DashboardSidebarLaneListProps) {
	const order = useSidebarLaneOrderStore((state) => state.order);
	const { pinnedPages, setFavorite } = usePinnedPages();
	const pinnedLayout = usePinnedLaneLayout(pinnedPages.length > 0);
	const listRef = useLaneDragAlignment();
	const lanes: Record<SidebarLaneKey, ReactNode> = {
		pinned: (
			<DashboardSidebarPinnedSection
				pinnedWorkspaces={pinnedWorkspaces}
				pinnedPages={pinnedPages}
				showsPinnedPages={pinnedLayout.showsPinnedPages}
				showsDropZone={pinnedLayout.showsInlineDropZone}
				isCollapsed={isCollapsed}
				onUnpinPage={(pageId) => setFavorite(pageId, false)}
				onWorkspaceHover={onWorkspaceHover}
			/>
		),
		workspaces: projectsLane,
		sessions: sessionsLane,
	};

	if (isCollapsed) {
		const hasRows: Record<SidebarLaneKey, boolean> = {
			pinned: pinnedWorkspaces.length > 0 || pinnedPages.length > 0,
			workspaces: hasProjects,
			sessions: hasSessions,
		};
		return order
			.filter((lane) => hasRows[lane])
			.map((lane, index) => (
				<Fragment key={lane}>
					{index > 0 && <div className="mx-3 my-1 border-b border-border" />}
					{lanes[lane]}
				</Fragment>
			));
	}

	const mountedLanes = order.filter(
		(lane) => lane !== "pinned" || pinnedLayout.isLaneMounted,
	);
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
						>
							{lanes[lane]}
						</SortableSidebarLane>
					))}
				</div>
			</SortableContext>
		</>
	);
}
