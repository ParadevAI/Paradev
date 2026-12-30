import { archivedDeletesAt } from "../archivedDeletesAt";

interface ArchivedHostWorkspace {
	id: string;
	createdByUserId?: string | null;
	archivedAt?: number | null;
	archiveReason?: "merged" | "deleted" | "user" | null;
}

/** How many of this device's workspaces a retention of `hours` puts past their delete time. */
export function countExpiredArchives(
	thisDeviceWorkspaces: ArchivedHostWorkspace[],
	{ hours, now, userId }: { hours: number; now: number; userId: string },
): number {
	return thisDeviceWorkspaces.filter((workspace) => {
		if (!userId || workspace.createdByUserId !== userId) return false;
		const deletesAt = archivedDeletesAt(
			{
				id: workspace.id,
				archivedAt: workspace.archivedAt ?? null,
				archiveReason: workspace.archiveReason ?? null,
				hostType: "local-device",
			},
			{ hours },
		);
		return deletesAt !== null && deletesAt <= now;
	}).length;
}
