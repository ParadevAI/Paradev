import type { ComponentType } from "react";

export interface FolderHeaderMenuProps {
	/** The group's color, or null for the default. */
	color: string | null;
	/** Absent where nothing keeps the group's name. */
	onRename?: () => void;
	/** Absent where nothing keeps the group's color. */
	onSetColor?: (color: string | null) => void;
	onDelete: () => void;
}

export type FolderHeaderMenuComponent = ComponentType<FolderHeaderMenuProps>;
