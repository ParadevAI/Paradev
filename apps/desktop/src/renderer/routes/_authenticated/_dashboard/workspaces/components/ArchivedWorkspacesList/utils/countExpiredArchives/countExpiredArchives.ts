import { archivedDeletesAt } from "../archivedDeletesAt";

interface ArchivedHostWorkspace {
	id: string;
	hostId: string;
	archivedAt?: number | null;
	archiveReason?: "merged" | "deleted" | "user" | null;
}

/** This device's archives that a retention of `hours` puts past their delete time. */
export function countExpiredArchives(
	archives: ArchivedHostWorkspace[],
	{
		machineId,
		hours,
		now,
	}: { machineId: string | null; hours: number; now: number },
): number {
	return archives.filter((workspace) => {
		if (workspace.hostId !== machineId) return false;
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
