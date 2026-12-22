import { useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { memo } from "react";
import { useNow } from "renderer/hooks/useNow";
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
}

export const ArchivedWorkspaceRow = memo(function ArchivedWorkspaceRow({
	workspace,
	deletesAt,
}: ArchivedWorkspaceRowProps) {
	const { t } = useLingui();
	const now = useNow(60_000).getTime();
	const { formatRelativeTime, formatAge } = useFormat();
	const restoreJustFailed = useArchivedRestoreFailures((state) =>
		state.workspaceIds.has(workspace.id),
	);
	const archivedAt = workspace.archivedAt ?? now;
	const isOverdue = deletesAt !== null && deletesAt - now < MINUTE_MS;
	const pendingDeleteAt = deletesAt !== null && !isOverdue ? deletesAt : null;

	const timeLabel = isOverdue
		? t({ message: "Deleting soon" })
		: pendingDeleteAt !== null
			? t({
					message: `${formatAge(2 * now - pendingDeleteAt, now)} left`,
					comment:
						"Time until an archived workspace is deleted. The placeholder is a short duration such as '21h'",
				})
			: t({
					message: `Archived ${formatRelativeTime(archivedAt, now)}`,
					comment:
						"The placeholder is a relative time in the past, such as '3 hours ago'",
				});

	return (
		<WorkspaceContextMenu workspace={workspace}>
			{(actions) => (
				<ArchivedWorkspaceRowView
					name={workspace.name}
					projectName={workspace.projectName}
					projectIconUrl={workspace.projectIconUrl}
					place={
						workspace.hostType === "cloud"
							? "cloud"
							: workspace.hostType === "local-device"
								? "this-device"
								: "other-device"
					}
					placeLabel={
						workspace.hostType === "cloud"
							? t({ message: "Cloud workspace" })
							: workspace.hostName
					}
					timeLabel={timeLabel}
					isBackAfterFailedRestore={restoreJustFailed}
					isDeletedSoon={
						isOverdue ||
						(pendingDeleteAt !== null &&
							pendingDeleteAt - now < DELETED_SOON_MS)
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
