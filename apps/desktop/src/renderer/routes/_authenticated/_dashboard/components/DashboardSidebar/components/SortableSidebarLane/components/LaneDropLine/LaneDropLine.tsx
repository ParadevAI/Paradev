import { useDndContext } from "@dnd-kit/core";
import { cn } from "@superset/ui/utils";
import type { SidebarLaneKey } from "renderer/stores/sidebar-lane-order";
import { laneDropOf } from "../../../../hooks/useSidebarDnd";

interface LaneDropLineProps {
	lane: SidebarLaneKey;
	isFirst: boolean;
	isLast: boolean;
}

/**
 * Shows where the dragged lane lands. A leaf component, because
 * `useDndContext` re-renders on every pointer move.
 */
export function LaneDropLine({ lane, isFirst, isLast }: LaneDropLineProps) {
	const { collisions } = useDndContext();
	const drop = laneDropOf(collisions);
	if (drop?.lane !== lane) return null;

	return (
		<div
			aria-hidden
			data-lane-drop-line={drop.side}
			className={cn(
				"pointer-events-none absolute inset-x-2 z-10 flex h-0.5 items-center",
				drop.side === "before"
					? isFirst
						? "top-0"
						: "-top-[7px]"
					: isLast
						? "bottom-6"
						: "-bottom-[7px]",
			)}
		>
			<div className="size-1.5 shrink-0 rounded-full border-[1.5px] border-ring" />
			<div className="h-0.5 min-w-0 flex-1 rounded-full bg-ring" />
		</div>
	);
}
