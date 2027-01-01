import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";

export function filterWorkspaces(
	sorted: HostWorkspaceItem[],
	query: string,
	projectNamesById: ReadonlyMap<string, string>,
	sessionsByWorkspace: ReadonlyMap<string, readonly { title: string }[]>,
): HostWorkspaceItem[] {
	const needle = query.trim().toLowerCase();
	if (!needle) return sorted;
	return sorted.filter(
		(workspace) =>
			workspace.name.toLowerCase().includes(needle) ||
			workspace.branch.toLowerCase().includes(needle) ||
			(workspace.projectId &&
				projectNamesById
					.get(workspace.projectId)
					?.toLowerCase()
					.includes(needle)) ||
			sessionsByWorkspace
				.get(workspace.id)
				?.some((row) => row.title.toLowerCase().includes(needle)),
	);
}
