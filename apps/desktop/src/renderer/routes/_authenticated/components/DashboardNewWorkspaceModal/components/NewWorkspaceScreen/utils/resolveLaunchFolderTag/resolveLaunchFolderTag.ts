import {
	laneProjectIdForScope,
	parseSidebarFolderKey,
} from "@superset/shared/workspace-tag-folders";

/** The folder's tag, while the launch still targets the folder's own lane. */
export function resolveLaunchFolderTag({
	folderId,
	projectId,
	isSession,
}: {
	folderId: string | null;
	projectId: string | null;
	isSession: boolean;
}): string | null {
	const folder = parseSidebarFolderKey(folderId);
	if (!folder) return null;
	const laneProjectId = laneProjectIdForScope(folder.projectId);
	const isFolderLane =
		laneProjectId === null
			? isSession
			: !isSession && laneProjectId === projectId;
	return isFolderLane ? folder.tag : null;
}
