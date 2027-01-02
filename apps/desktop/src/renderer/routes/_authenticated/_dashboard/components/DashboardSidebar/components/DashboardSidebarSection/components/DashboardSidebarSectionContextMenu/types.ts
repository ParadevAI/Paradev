export interface DashboardSidebarSectionActionsProps {
	color: string | null;
	/** Absent for a legacy group: it has no tag to file the workspace under. */
	onNewWorkspace?: () => void;
	/** The Sessions lane creates sessions. */
	createsSession?: boolean;
	onRename: () => void;
	onSetColor?: (color: string | null) => void;
	onDelete: () => void;
	/** Tag-backed folders only: hide the folder without untagging anyone. */
	onHide?: () => void;
}

export type SectionActionsMenuKind = "context" | "dropdown";
