import { Fragment } from "react";
import { DashboardSidebarBulkActions } from "../../components/DashboardSidebarBulkActions";
import { DashboardSidebarProjectSection } from "../../components/DashboardSidebarProjectSection";
import { DashboardSidebarSectionHeader } from "../../components/DashboardSidebarSectionHeader";
import { DashboardSidebarShellHeader } from "../../components/DashboardSidebarShellHeader";
import { SidebarTopOverlaySlot } from "../../components/SidebarTopOverlaySlot";
import { SidebarTopOverlayProvider } from "../../providers/SidebarTopOverlayProvider";
import type { DashboardSidebarProject } from "../../types";
import { SidebarStoryFrame } from "../SidebarStoryFrame";

interface BulkActionsStoryProps {
	project: DashboardSidebarProject;
	headerLabel: string;
	hasShellHeader?: boolean;
}

/** The toolbar with the rows that select into it; it has no props for the selection. */
export function BulkActionsStory({
	project,
	headerLabel,
	hasShellHeader = false,
}: BulkActionsStoryProps) {
	const Overlay = hasShellHeader ? SidebarTopOverlayProvider : Fragment;
	return (
		<div className="w-72 bg-background py-2" data-workspace-selection-surface>
			<SidebarStoryFrame projects={[project]}>
				<Overlay>
					{hasShellHeader && (
						<>
							<DashboardSidebarShellHeader />
							<SidebarTopOverlaySlot />
						</>
					)}
					<DashboardSidebarBulkActions
						projects={[project]}
						sessionChildren={[]}
					>
						<DashboardSidebarSectionHeader
							label={headerLabel}
							isCollapsed={false}
							onToggle={() => {}}
						/>
					</DashboardSidebarBulkActions>
					<DashboardSidebarProjectSection
						project={project}
						workspaceShortcutLabels={new Map()}
						onWorkspaceHover={() => {}}
						onToggleCollapse={() => {}}
					/>
				</Overlay>
			</SidebarStoryFrame>
		</div>
	);
}
