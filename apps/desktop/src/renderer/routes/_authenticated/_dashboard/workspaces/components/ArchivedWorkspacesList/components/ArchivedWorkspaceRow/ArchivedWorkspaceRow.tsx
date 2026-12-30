import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { memo } from "react";
import type { ArchiveCleanupReason } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import { WorkspaceContextMenu } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceContextMenu";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { useArchivedRestoreFailures } from "renderer/stores/archived-restore-failures";
import { ArchivedWorkspaceRowView } from "./components/ArchivedWorkspaceRowView";

const MINUTE_MS = 60 * 1000;
const DELETED_SOON_MS = 3 * 60 * MINUTE_MS;

interface ArchivedWorkspaceRowProps {
	workspace: AccessibleV2Workspace;
	/** Null when this client cannot know the host's retention. */
	deletesAt: number | null;
	now: number;
	cleanupReason?: ArchiveCleanupReason;
}

export const ArchivedWorkspaceRow = memo(function ArchivedWorkspaceRow({
	workspace,
	now,
	deletesAt,
	cleanupReason,
}: ArchivedWorkspaceRowProps) {
	const { t } = useLingui();
	const { formatRelativeTime, formatAge, formatDateTime } = useFormat();
	const restoreJustFailed = useArchivedRestoreFailures((state) =>
		state.workspaceIds.has(workspace.id),
	);
	const archivedAt = workspace.archivedAt;
	const isOverdue = deletesAt !== null && deletesAt <= now;
	const pendingDeleteAt =
		deletesAt !== null && deletesAt - now >= MINUTE_MS ? deletesAt : null;

	const retentionLabel =
		pendingDeleteAt !== null
			? t({
					message: `${formatAge(2 * now - pendingDeleteAt, now)} left`,
					comment:
						"Time until an archived workspace is deleted. The placeholder is a short duration such as '21h'",
				})
			: isOverdue
				? cleanupReason
					? null
					: t({ message: "Cleanup pending" })
				: deletesAt !== null
					? t({ message: "Deleting soon" })
					: null;
	const timeLabel =
		archivedAt === null
			? t({ message: "Archived" })
			: t({
					message: `Archived ${formatRelativeTime(archivedAt, now)}`,
					comment:
						"The placeholder is a relative time in the past, such as '3 hours ago'",
				});

	return (
		<WorkspaceContextMenu workspace={workspace}>
			{(actions) => (
				<ArchivedWorkspaceRowView
					workspace={workspace}
					archivedAtLabel={
						archivedAt === null
							? timeLabel
							: [timeLabel, formatDateTime(archivedAt), retentionLabel]
									.filter(Boolean)
									.join("\n")
					}
					cleanupReason={isOverdue ? cleanupReason : undefined}
					retentionLabel={retentionLabel}
					timeLabel={archivedAt === null ? "—" : formatAge(archivedAt, now)}
					isBackAfterFailedRestore={restoreJustFailed}
					isDeletedSoon={
						deletesAt !== null &&
						!isOverdue &&
						deletesAt - now < DELETED_SOON_MS
					}
					restore={
						actions.canRestore
							? {
									blockedReason: actions.isRestoreBlocked
										? t({ message: `${workspace.hostName}: device offline` })
										: undefined,
									onRestore: actions.restore,
								}
							: undefined
					}
					onDeleteForever={
						actions.canDelete ? actions.openDeleteDialog : undefined
					}
					onRowClick={
						actions.canRestore && !actions.isRestoreBlocked
							? actions.restore
							: undefined
					}
				/>
			)}
		</WorkspaceContextMenu>
	);
});
