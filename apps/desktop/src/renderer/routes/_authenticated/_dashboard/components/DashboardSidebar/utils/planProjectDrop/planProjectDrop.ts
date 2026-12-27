import type { DashboardSidebarProject } from "../../types";

export interface ProjectDrop {
	order: string[];
	projectId: string;
	groupId: string | null;
}

/** What a project drop writes, or null when the drop must change nothing. */
export function planProjectDrop(
	projects: DashboardSidebarProject[],
	reordered: string[],
	moved: { projectId: string; groupId: string | null },
	isIconRail: boolean,
): ProjectDrop | null {
	const current = projects.find((project) => project.id === moved.projectId);
	// The icon rail shows no section headers, so a drop there must not
	// move a project to another section.
	if (isIconRail && current && current.groupId !== moved.groupId) return null;
	return { order: reordered, ...moved };
}
