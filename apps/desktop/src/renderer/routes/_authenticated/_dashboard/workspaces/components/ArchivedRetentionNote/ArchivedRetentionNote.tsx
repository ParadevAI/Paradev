import { Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

interface ArchivedRetentionNoteProps {
	workspaces: AccessibleV2Workspace[];
	className?: string;
}

export function ArchivedRetentionNote({
	workspaces,
	className,
}: ArchivedRetentionNoteProps) {
	const hasLocalArchive = workspaces.some(
		(workspace) =>
			workspace.hostType !== "cloud" && workspace.archiveReason === "user",
	);
	if (!hasLocalArchive) return null;
	const hasCloudArchive = workspaces.some(
		(workspace) => workspace.hostType === "cloud",
	);

	return (
		<span className={cn("text-[11px] text-muted-foreground", className)}>
			{hasCloudArchive ? (
				<Trans>
					Workspaces on your devices are deleted 15 days after archiving
				</Trans>
			) : (
				<Trans>Deleted 15 days after archiving</Trans>
			)}
		</span>
	);
}
