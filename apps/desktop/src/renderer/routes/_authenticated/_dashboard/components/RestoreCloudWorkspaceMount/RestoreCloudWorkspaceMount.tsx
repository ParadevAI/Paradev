import { useLingui } from "@lingui/react/macro";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useUnarchiveCloudWorkspace } from "renderer/routes/_authenticated/_dashboard/hooks/useUnarchiveCloudWorkspace";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useArchivedRestoreFailures } from "renderer/stores/archived-restore-failures";
import { useRestoreCloudWorkspaceIntent } from "renderer/stores/restore-cloud-workspace-intent";

const RESTORE_PROGRESS_DELAY_MS = 300;
const RESTORED_TOAST_DURATION_MS = 8_000;

/**
 * Restores an archived cloud workspace in place: the list that asked stays
 * on screen, and the toast offers the workspace.
 */
export function RestoreCloudWorkspaceMount() {
	const { t } = useLingui();
	const navigate = useNavigate();
	const target = useRestoreCloudWorkspaceIntent((state) => state.target);
	const close = useRestoreCloudWorkspaceIntent((state) => state.close);
	const unarchive = useUnarchiveCloudWorkspace();

	useEffect(() => {
		if (!target) return;
		const { workspaceId, workspaceName } = target;
		close(workspaceId);
		const toastId = `restore-${workspaceId}`;
		const progressTimer = setTimeout(
			() =>
				toast.loading(t({ message: `Restoring "${workspaceName}"…` }), {
					id: toastId,
				}),
			RESTORE_PROGRESS_DELAY_MS,
		);
		unarchive(workspaceId, {
			open: false,
			onError: () => {
				clearTimeout(progressTimer);
				toast.dismiss(toastId);
				useArchivedRestoreFailures.getState().mark(workspaceId);
			},
			onSuccess: () => {
				clearTimeout(progressTimer);
				toast.success(t({ message: `Restored "${workspaceName}"` }), {
					id: toastId,
					duration: RESTORED_TOAST_DURATION_MS,
					action: {
						label: t({ message: "Open" }),
						onClick: () => navigateToWorkspace(workspaceId, navigate),
					},
				});
			},
		});
	}, [target, close, unarchive, t, navigate]);

	return null;
}
