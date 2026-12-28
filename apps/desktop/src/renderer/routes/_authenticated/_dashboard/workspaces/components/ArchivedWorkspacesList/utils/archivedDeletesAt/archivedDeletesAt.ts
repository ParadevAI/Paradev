import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

const HOUR_MS = 60 * 60 * 1000;
/** The host deletes a "0 hours" archive after its one-minute stop grace. */
const IMMEDIATE_DELETE_MS = 60 * 1000;

export interface ArchivedRetention {
	/** This device's setting; null while unknown. */
	hours: number | null;
	overrides?: { id: string; archivedAt: number | null; hours: number }[];
}

/**
 * When the host deletes an archived workspace's folder, or null when this
 * client cannot know: only this device's retention setting is readable here.
 */
export function archivedDeletesAt(
	workspace: Pick<
		AccessibleV2Workspace,
		"id" | "archivedAt" | "archiveReason" | "hostType"
	>,
	{ hours, overrides }: ArchivedRetention,
): number | null {
	if (
		workspace.archivedAt == null ||
		workspace.archiveReason !== "user" ||
		workspace.hostType !== "local-device"
	) {
		return null;
	}
	const override = overrides?.find(
		(row) => row.id === workspace.id && row.archivedAt === workspace.archivedAt,
	);
	const retentionHours = override?.hours ?? hours;
	if (retentionHours === null) return null;
	return (
		workspace.archivedAt +
		(retentionHours === 0 ? IMMEDIATE_DELETE_MS : retentionHours * HOUR_MS)
	);
}
