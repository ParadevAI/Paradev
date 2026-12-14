import { DashboardSidebarProjectSection } from "../../components/DashboardSidebarProjectSection";
import { DashboardSidebarSectionHeader } from "../../components/DashboardSidebarSectionHeader";
import type { DashboardSidebarProject } from "../../types";
import { SidebarStoryFrame } from "../SidebarStoryFrame";

interface WorkspaceSelectionStoryProps {
	project: DashboardSidebarProject;
	headerLabel: string;
}

export function WorkspaceSelectionStory({
	project,
	headerLabel,
}: WorkspaceSelectionStoryProps) {
	return (
		<div className="w-72 bg-background py-2" data-workspace-selection-surface>
			<SidebarStoryFrame projects={[project]}>
				<DashboardSidebarSectionHeader
					label={headerLabel}
					isCollapsed={false}
					onToggle={() => {}}
				/>
				<DashboardSidebarProjectSection
					project={project}
					workspaceShortcutLabels={new Map()}
					onWorkspaceHover={() => {}}
					onToggleCollapse={() => {}}
				/>
			</SidebarStoryFrame>
		</div>
	);
}
