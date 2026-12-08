import {
	formatCompactDuration,
	formatCompactRelativeTime,
	getActiveLocale,
} from "@superset/i18n/format";
import type { WorkspaceRunStatus } from "renderer/hooks/host-workspaces/useHostWorkspaces";

export const RUN_STATUS_DUE_SOON_MS = 5 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export type WorkspaceRunStatusTone = "muted" | "due-soon" | "overdue";

export interface WorkspaceRunStatusDescription {
	/** Time since the turn started, e.g. "1h 20m". */
	elapsed: string | null;
	/** When the agent last checked in, e.g. "12m ago". */
	checked: string | null;
	/** "in 8m" while upcoming; "8m" once overdue by a minute or more. */
	due: { state: "upcoming" | "overdue"; text: string } | null;
	tone: WorkspaceRunStatusTone;
}

export function getWorkspaceRunStatusTone(
	dueAt: number | null,
	now: number,
): WorkspaceRunStatusTone {
	if (dueAt == null) return "muted";
	if (now >= dueAt) return "overdue";
	return dueAt - now <= RUN_STATUS_DUE_SOON_MS ? "due-soon" : "muted";
}

export function describeWorkspaceRunStatus(
	status: WorkspaceRunStatus,
	now: number,
	locale = getActiveLocale(),
): WorkspaceRunStatusDescription {
	const { startedAt, checkedAt, dueAt } = status;
	const overdueMs = dueAt == null ? 0 : now - dueAt;
	return {
		elapsed:
			startedAt == null ? null : formatCompactDuration(now - startedAt, locale),
		checked:
			checkedAt == null
				? null
				: formatCompactRelativeTime(Math.min(checkedAt, now), now, locale),
		due:
			dueAt == null
				? null
				: overdueMs >= MINUTE_MS
					? {
							state: "overdue",
							text: formatCompactDuration(overdueMs, locale),
						}
					: {
							state: "upcoming",
							text: formatCompactRelativeTime(dueAt, now, locale),
						},
		tone: getWorkspaceRunStatusTone(dueAt, now),
	};
}
