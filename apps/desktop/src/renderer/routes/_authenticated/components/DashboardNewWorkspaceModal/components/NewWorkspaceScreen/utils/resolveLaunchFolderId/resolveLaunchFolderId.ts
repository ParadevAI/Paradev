import {
	laneProjectIdForScope,
	parseSidebarFolderKey,
} from "@superset/shared/workspace-tag-folders";

interface CloudLaunch {
	/** The environment's primary repository; the sidebar files the row by it. */
	repository: { owner: string; name: string } | null;
	projects: readonly {
		id: string;
		githubOwner: string | null;
		githubRepoName: string | null;
	}[];
}

/** The folder id, while the launch still lands in the folder's own lane. */
export function resolveLaunchFolderId({
	folderId,
	projectId,
	isSession,
	cloud,
}: {
	folderId: string | null;
	projectId: string | null;
	isSession: boolean;
	/** Set for a cloud launch, which has no Sessions lane. */
	cloud: CloudLaunch | null;
}): string | null {
	const folder = parseSidebarFolderKey(folderId);
	if (!folder) return null;
	const folderLaneProjectId = laneProjectIdForScope(folder.projectId);
	if (cloud) {
		const repository = cloud.repository;
		if (!repository || folderLaneProjectId === null) return null;
		const fullName = `${repository.owner}/${repository.name}`.toLowerCase();
		const laneProject = cloud.projects.find(
			(project) =>
				`${project.githubOwner}/${project.githubRepoName}`.toLowerCase() ===
				fullName,
		);
		return laneProject?.id === folderLaneProjectId ? folderId : null;
	}
	const isFolderLane =
		folderLaneProjectId === null
			? isSession
			: !isSession && folderLaneProjectId === projectId;
	return isFolderLane ? folderId : null;
}
