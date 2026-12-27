import type { DashboardSidebarProject } from "../../types";

/**
 * Projects in sidebar render order: each section's projects in section order,
 * then the ungrouped ones. A project whose section no longer exists counts as
 * ungrouped.
 */
export function orderProjectsByGroup(
	projects: DashboardSidebarProject[],
	groups: readonly { id: string }[],
): DashboardSidebarProject[] {
	if (groups.length === 0) {
		return projects.some((project) => project.groupId !== null)
			? projects.map(ungroup)
			: projects;
	}
	const byGroup = new Map<string, DashboardSidebarProject[]>(
		groups.map((group) => [group.id, []]),
	);
	const ungrouped: DashboardSidebarProject[] = [];
	for (const project of projects) {
		const bucket =
			project.groupId === null ? undefined : byGroup.get(project.groupId);
		if (bucket) bucket.push(project);
		else ungrouped.push(ungroup(project));
	}
	return [...[...byGroup.values()].flat(), ...ungrouped];
}

function ungroup(project: DashboardSidebarProject): DashboardSidebarProject {
	return project.groupId === null ? project : { ...project, groupId: null };
}
