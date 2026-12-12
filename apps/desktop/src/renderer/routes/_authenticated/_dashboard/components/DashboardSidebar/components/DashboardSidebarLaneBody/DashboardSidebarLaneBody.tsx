import type { ReactNode } from "react";
import { useDashboardSidebarDnd } from "../../hooks/useSidebarDnd";
import { DashboardSidebarCollapsible } from "../DashboardSidebarCollapsible";

interface DashboardSidebarLaneBodyProps {
	isCollapsed: boolean;
	children: ReactNode;
}

/** Every lane folds to its header while one is dragged, so the drop targets stay close. */
export function DashboardSidebarLaneBody({
	isCollapsed,
	children,
}: DashboardSidebarLaneBodyProps) {
	const { activeType } = useDashboardSidebarDnd();
	return (
		<DashboardSidebarCollapsible
			isCollapsed={isCollapsed || activeType === "lane"}
		>
			{children}
		</DashboardSidebarCollapsible>
	);
}
