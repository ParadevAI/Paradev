import { useDroppable } from "@dnd-kit/core";
import { cn } from "@superset/ui/utils";
import {
	dropZoneId,
	PINNED_CONTAINER,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";

interface PinDropTargetProps {
	/** Classes added while a row hovers it, e.g. an opaque fill over the header. */
	overClassName?: string;
}

/**
 * The Pinned lane's target while it has no rows. It shows nothing until a
 * row hovers it, then the lane highlight and an insertion line. A leaf
 * component, so that `isOver` re-renders only this element per pointer move.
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
						className="absolute inset-x-0 bottom-1 h-0 before:absolute before:top-[-1px] before:right-2 before:left-2 before:h-0.5 before:rounded-full before:bg-ring before:content-[''] after:absolute after:top-[-4px] after:left-1 after:size-2 after:rounded-full after:border-2 after:border-ring after:bg-sidebar after:content-['']"
					/>
				</>
			)}
		</div>
	);
}
