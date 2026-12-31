import type { ReactNode } from "react";

export interface ProjectGroupMenuProps {
	/** False at the section limit. */
	canCreate: boolean;
	onRename: () => void;
	onCreate: () => void;
	/** The section's projects stay, in no section. */
	onRemove: () => void;
	children: ReactNode;
}
