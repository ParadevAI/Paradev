import { useDroppable } from "@dnd-kit/core";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import {
	projectGroupDropId,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";

interface DashboardSidebarUngroupedDropTargetProps {
	disabled: boolean;
	className?: string;
	children: ReactNode;
}

/** Wraps the Projects header so a dragged project can leave its section. */
export function DashboardSidebarUngroupedDropTarget({
	disabled,
	className,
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
			className={cn(className, isOver && "rounded-md bg-fill-hover")}
		>
			{children}
		</div>
	);
}
