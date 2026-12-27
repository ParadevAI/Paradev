import { useDroppable } from "@dnd-kit/core";
import type { ReactNode } from "react";
import {
	projectGroupDropId,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";

interface DashboardSidebarUngroupedDropTargetProps {
	disabled: boolean;
	children: ReactNode;
}

/** Wraps the Projects header so a dragged project can leave its section. */
export function DashboardSidebarUngroupedDropTarget({
	disabled,
	children,
}: DashboardSidebarUngroupedDropTargetProps) {
	const { activeType } = useDashboardSidebarDnd();
	const { setNodeRef, isOver } = useDroppable({
		id: projectGroupDropId(null),
		disabled: disabled || activeType !== "project",
	});
	return (
		<div
			ref={setNodeRef}
			className={isOver ? "rounded-md bg-fill-hover" : undefined}
		>
			{children}
		</div>
	);
}
