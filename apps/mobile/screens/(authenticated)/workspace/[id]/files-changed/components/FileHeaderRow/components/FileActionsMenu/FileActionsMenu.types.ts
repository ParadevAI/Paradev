import type { ComponentType } from "react";

export interface FileActionsMenuProps {
	onCopyPath: () => void;
	onViewFile: () => void;
	onAddComment: () => void;
	/** Left out where the list is not the worktree as it is now. */
	onDelete?: () => void;
}

export type FileActionsMenuComponent = ComponentType<FileActionsMenuProps>;
