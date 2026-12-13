import type { ComponentProps } from "react";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import { DashboardSidebarLanesView } from "../../../../components/DashboardSidebarLanesView";

type SidebarLanesStoryContentProps = Omit<
	ComponentProps<typeof DashboardSidebarLanesView>,
	"workspacesListCollapsed"
>;

/** Reads the collapse of the Projects lane from the store the real container reads. */
export function SidebarLanesStoryContent(props: SidebarLanesStoryContentProps) {
	const workspacesListCollapsed = useSidebarSectionsCollapseStore(
		(state) => state.collapsed.workspaces,
	);
	return (
		<DashboardSidebarLanesView
			{...props}
			workspacesListCollapsed={workspacesListCollapsed}
		/>
	);
}
