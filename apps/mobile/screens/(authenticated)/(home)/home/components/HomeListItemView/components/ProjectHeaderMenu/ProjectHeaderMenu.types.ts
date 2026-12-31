import type { ReactNode } from "react";

export interface ProjectHeaderMenuProps {
	/** Home's sections that hold projects, in list order. */
	sections: { id: string; name: string }[];
	/** The section the project is in, or null. */
	current: string | null;
	/** False at the section limit. */
	canCreate: boolean;
	onMove: (sectionId: string | null) => void;
	onCreate: () => void;
	children: ReactNode;
}
