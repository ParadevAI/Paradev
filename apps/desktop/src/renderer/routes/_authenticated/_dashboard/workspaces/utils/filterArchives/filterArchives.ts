import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";
import {
	WHERE_FILTER_ANYWHERE,
	WHERE_FILTER_CLOUD,
} from "../../stores/workspacesFilterStore";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const periods = { hour: HOUR, day: DAY, week: 7 * DAY, month: 30 * DAY };

export type ArchivePeriod = keyof typeof periods | "older" | "all";

export function filterArchives(
	workspaces: AccessibleV2Workspace[],
	period: ArchivePeriod,
	now: number,
) {
	return workspaces
		.filter((workspace) => {
			if (workspace.archiveReason !== "user") return false;
			if (period === "all") return true;
			if (workspace.archivedAt === null) return false;
			const age = now - workspace.archivedAt;
			return period === "older" ? age > periods.month : age <= periods[period];
		})
		.sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
}

export function archiveResultsState(
	whereFilter: string,
	isReady: boolean,
	cloudArchivesFailed: boolean,
	count: number,
) {
	const showCloudError =
		cloudArchivesFailed &&
		(whereFilter === WHERE_FILTER_CLOUD ||
			whereFilter === WHERE_FILTER_ANYWHERE);
	// Cache-first rule: only a settled source may claim emptiness.
	const complete = isReady && !showCloudError;
	return {
		showCloudError,
		showCount: complete || count > 0,
		showEmpty: complete && count === 0,
	};
}
