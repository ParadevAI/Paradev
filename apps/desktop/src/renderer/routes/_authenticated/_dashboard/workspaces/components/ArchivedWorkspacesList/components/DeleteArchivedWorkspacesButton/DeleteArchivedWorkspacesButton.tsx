import { Trans } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuTrash2 } from "react-icons/lu";
import { useBulkDeleteWorkspacesIntent } from "renderer/routes/_authenticated/_dashboard/stores/bulkDeleteWorkspacesIntent";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

interface DeleteArchivedWorkspacesButtonProps {
	workspaces: AccessibleV2Workspace[];
	className?: string;
	disabled: boolean;
}

/** Deletes the user-archived local workspaces in a list; cloud ones are skipped. */
export function DeleteArchivedWorkspacesButton({
	workspaces,
	className,
	disabled,
}: DeleteArchivedWorkspacesButtonProps) {
	const { formatNumber } = useFormat();
	const isDeleting = useBulkDeleteWorkspacesIntent(
		(state) => state.phase === "running",
	);
	const targets = workspaces.filter(
		(workspace) =>
			workspace.isCreatedByCurrentUser &&
			workspace.hostType !== "cloud" &&
			workspace.archiveReason === "user",
	);
	if (targets.length === 0) return null;

	return (
		<div className="not-first:border-l not-first:pl-2">
			<Button
				type="button"
				variant="ghost"
				size="sm"
				disabled={disabled || isDeleting}
				className={cn(
					"h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-destructive",
					className,
				)}
				onClick={() =>
					useBulkDeleteWorkspacesIntent.getState().request(
						targets.map(({ id, name, branch, hostId }) => ({
							id,
							name,
							branch,
							hostId,
						})),
					)
				}
			>
				<LuTrash2 className="size-3" />
				<Trans>Delete mine…</Trans> ({formatNumber(targets.length)})
			</Button>
		</div>
	);
}
