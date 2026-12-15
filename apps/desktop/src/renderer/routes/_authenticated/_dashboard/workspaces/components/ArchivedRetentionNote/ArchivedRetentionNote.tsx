import { Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

interface ArchivedRetentionNoteProps {
	workspaces: AccessibleV2Workspace[];
	className?: string;
}

/** Tells the user the host cleans up local archives; cloud ones follow their own rule. */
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
				<Trans>Local workspaces are deleted 15 days after archiving</Trans>
			) : (
				<Trans>Deleted 15 days after archiving</Trans>
			)}
		</span>
	);
}
