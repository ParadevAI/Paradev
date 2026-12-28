import { archivedDeletesAt } from "../archivedDeletesAt";

interface ArchivedHostWorkspace {
	id: string;
	archivedAt?: number | null;
	archiveReason?: "merged" | "deleted" | "user" | null;
}

/** How many of this device's workspaces a retention of `hours` puts past their delete time. */
export function countExpiredArchives(
	thisDeviceWorkspaces: ArchivedHostWorkspace[],
	{ hours, now }: { hours: number; now: number },
): number {
	return thisDeviceWorkspaces.filter((workspace) => {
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
