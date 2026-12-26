import type { AccessibleV2Workspace } from "../../../../hooks/useAccessibleWorkspaces";
import { workspaceMatchesSearch } from "../../../../utils/workspaceMatchesSearch";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const periods = { hour: HOUR, day: DAY, week: 7 * DAY, month: 30 * DAY };

export interface ArchiveFilters {
	creator: string;
	period: keyof typeof periods | "older" | "all";
	host: AccessibleV2Workspace["hostType"] | "all";
}

export const ALL_ARCHIVES: ArchiveFilters = {
	creator: "all",
	period: "all",
	host: "all",
};

export function filterArchives(
	workspaces: AccessibleV2Workspace[],
	{ creator, period, host }: ArchiveFilters,
	searchQuery: string,
	now: number,
) {
	return workspaces
		.filter((workspace) => {
			if (
				creator !== "all" &&
				creator !== (workspace.createdByUserId ?? "unknown")
			)
				return false;
			if (host !== "all" && host !== workspace.hostType) return false;
			if (period !== "all") {
				if (workspace.archivedAt === null) return false;
				const age = now - workspace.archivedAt;
				if (period === "older" ? age <= periods.month : age > periods[period])
					return false;
			}
			return workspaceMatchesSearch(workspace, searchQuery);
		})
		.sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
}

export function archiveResultsState(
	host: ArchiveFilters["host"],
	isReady: boolean,
	cloudArchivesFailed: boolean,
	count: number,
) {
	const showCloudError =
		cloudArchivesFailed && (host === "cloud" || host === "all");
	// Cache-first rule: only a settled source may claim emptiness.
	const complete = isReady && !showCloudError;
	return {
		showCloudError,
		showCount: complete || count > 0,
		showEmpty: complete && count === 0,
	};
}
