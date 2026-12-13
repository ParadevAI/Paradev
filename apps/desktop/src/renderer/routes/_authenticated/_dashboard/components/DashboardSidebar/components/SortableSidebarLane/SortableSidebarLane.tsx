import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useMemo } from "react";
import type { SidebarLaneKey } from "renderer/stores/sidebar-lane-order";
import { laneId } from "../../hooks/useSidebarDnd";
import { SidebarLaneDragHandleProvider } from "./laneDragHandle";

interface SortableSidebarLaneProps {
	lane: SidebarLaneKey;
	isLast: boolean;
	isDragDisabled: boolean;
	onMove: (lane: SidebarLaneKey, direction: -1 | 1) => void;
	children: ReactNode;
}

export function SortableSidebarLane({
	lane,
	isLast,
	isDragDisabled,
	onMove,
	children,
}: SortableSidebarLaneProps) {
	const { listeners, setNodeRef, transform, transition, isDragging } =
		useSortable({ id: laneId(lane), disabled: isDragDisabled });
	const dragHandle = useMemo(() => {
		// Enter and Space on the header already toggle the lane.
		const { onKeyDown: _onKeyDown, ...pointerListeners } = listeners ?? {};
		return {
			listeners: pointerListeners,
			isBlocked: isDragDisabled,
			move: (direction: -1 | 1) => onMove(lane, direction),
		};
	}, [listeners, isDragDisabled, onMove, lane]);

	return (
		<div
			ref={setNodeRef}
			style={{
				transform: CSS.Translate.toString(transform),
				transition,
				opacity: isDragging ? 0.5 : undefined,
			}}
			className={cn(
				"mt-3 first:mt-0",
				isLast ? "pb-8" : lane !== "workspaces" && "pb-1",
			)}
		>
			<SidebarLaneDragHandleProvider value={dragHandle}>
				{children}
			</SidebarLaneDragHandleProvider>
		</div>
	);
}
