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

	return (
		<p className={cn("text-[11px] text-muted-foreground", className)}>
			<Trans>
				Archived workspaces are deleted 15 days after archiving, unless they
				have unsaved work.
			</Trans>
		</p>
	);
}
