import { useDroppable } from "@dnd-kit/core";
import { cn } from "@superset/ui/utils";
import {
	dropZoneId,
	PINNED_CONTAINER,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";

interface PinDropTargetProps {
	/** Classes added while a row is over the target. */
	overClassName?: string;
}

/**
 * The Pinned lane's target while it has no rows. It shows nothing until a
 * dragged row is over it. A leaf component, because `useDroppable` re-renders
 * on every pointer move.
 */
export function PinDropTarget({ overClassName }: PinDropTargetProps) {
	const { setNodeRef, isOver: isPointerOver } = useDroppable({
		id: dropZoneId(PINNED_CONTAINER),
	});
	const { activeType, activeContainer } = useDashboardSidebarDnd();
	// Once the row moves into the lane, dnd-kit reports the row as the target.
	const isOver =
		isPointerOver ||
		(activeType === "workspace" && activeContainer === PINNED_CONTAINER);

	return (
		<div
			ref={setNodeRef}
			data-pin-drop-target={isOver ? "over" : "idle"}
			className={cn(
				"relative mx-2 h-8 rounded-[10px]",
				isOver && overClassName,
			)}
		>
			{isOver && (
				<>
					<div className="absolute inset-0 rounded-[10px] bg-fill-hover ring-1 ring-border ring-inset" />
					<div
						aria-hidden
						className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-muted-foreground"
					/>
				</>
			)}
		</div>
	);
}
