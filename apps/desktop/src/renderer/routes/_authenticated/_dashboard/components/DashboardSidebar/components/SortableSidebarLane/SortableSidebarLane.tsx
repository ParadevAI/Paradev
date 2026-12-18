import { useDraggable, useDroppable } from "@dnd-kit/core";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useCallback, useMemo } from "react";
import type { SidebarLaneKey } from "renderer/stores/sidebar-lane-order";
import { laneId } from "../../hooks/useSidebarDnd";
import { LaneDropLine } from "./components/LaneDropLine";
import { SidebarLaneDragHandleProvider } from "./laneDragHandle";

interface SortableSidebarLaneProps {
	lane: SidebarLaneKey;
	isFirst: boolean;
	isLast: boolean;
	isDragDisabled: boolean;
	children: ReactNode;
}

/**
 * A lane that its header drags to a new place among the others. The lane
 * stays where it is for the whole drag: a ghost of the header follows the
 * pointer and a line shows the landing place.
 */
export function SortableSidebarLane({
	lane,
	isFirst,
	isLast,
	isDragDisabled,
	children,
}: SortableSidebarLaneProps) {
	const id = laneId(lane);
	const {
		listeners,
		setNodeRef: setDraggableRef,
		isDragging,
	} = useDraggable({ id, disabled: isDragDisabled });
	const { setNodeRef: setDroppableRef } = useDroppable({ id });
	const setNodeRef = useCallback(
		(node: HTMLDivElement | null) => {
			setDraggableRef(node);
			setDroppableRef(node);
		},
		[setDraggableRef, setDroppableRef],
	);
	const dragHandle = useMemo(() => {
		// Enter and Space on the header already toggle the lane.
		const { onKeyDown: _onKeyDown, ...pointerListeners } = listeners ?? {};
		return { listeners: pointerListeners, isBlocked: isDragDisabled };
	}, [listeners, isDragDisabled]);

	return (
		<div
			ref={setNodeRef}
			data-sidebar-lane={lane}
			className={cn(
				"relative mt-3 first:mt-0",
				isLast ? "pb-8" : lane !== "workspaces" && "pb-1",
			)}
		>
			<div inert={isDragging} className={cn(isDragging && "opacity-20")}>
				<SidebarLaneDragHandleProvider value={dragHandle}>
					{children}
				</SidebarLaneDragHandleProvider>
			</div>
			<LaneDropLine lane={lane} isFirst={isFirst} isLast={isLast} />
		</div>
	);
}
