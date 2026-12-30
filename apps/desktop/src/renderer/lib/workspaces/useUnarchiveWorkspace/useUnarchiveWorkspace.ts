import { useLingui } from "@lingui/react/macro";
import type { AppRouter } from "@superset/host-service";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import type { inferRouterInputs } from "@trpc/server";
import { useCallback, useRef } from "react";
import { toHostWorkspaceRow } from "renderer/hooks/host-workspaces/useHostWorkspaces/useHostWorkspaces.utils";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useArchivedRestoreFailures } from "renderer/stores/archived-restore-failures";

export type UnarchiveWorkspaceSource =
	inferRouterInputs<AppRouter>["workspace"]["unarchive"]["source"];

export interface UnarchiveWorkspaceInput {
	workspaceId: string;
	source: UnarchiveWorkspaceSource;
	/** Asked once the host has restored the workspace: navigate to it? */
	shouldOpen?: () => boolean;
}

/** A restore faster than this shows no progress toast. */
const RESTORE_PROGRESS_DELAY_MS = 300;
const RESTORED_TOAST_DURATION_MS = 8_000;

/** Resolves true once the host has restored the workspace. */
export function useUnarchiveWorkspace(): (
	input: UnarchiveWorkspaceInput,
) => Promise<boolean> {
	const { t } = useLingui();
	const navigate = useNavigate();
	const { findWorkspace, cache } = useHostWorkspaces();
	// An Undo toast keeps this callback for seconds; it must read the row as
	// it is now, or a failed restore would roll back to a stale live row.
	const findWorkspaceRef = useRef(findWorkspace);
	findWorkspaceRef.current = findWorkspace;

	// Archives again, for Undo on the "Restored" toast.
	const archiveAgain = useCallback(
		async (workspaceId: string) => {
			const row = findWorkspaceRef.current(workspaceId);
			if (!row || row.archivedAt != null) return;
			const hostUrl = cache.resolveHostUrl(row.hostId);
			if (!hostUrl) return;
			const captured = toHostWorkspaceRow(row);
			cache.upsertWorkspace({
				...captured,
				archivedAt: Date.now(),
				archiveReason: "user",
			});
			try {
				await getHostServiceClientByUrl(hostUrl).workspace.archive.mutate({
					workspaceId,
					source: "workspaces-page",
				});
			} catch (error) {
				cache.upsertWorkspace(captured);
				cache.invalidateHost(row.hostId);
				const name = row.name || row.branch;
				toast.error(
					t({
						message: `Failed to archive "${name}": ${errorMessage(error, t({ message: "Unknown error" }))}`,
					}),
				);
			}
		},
		[cache, t],
	);

	const unarchive = useCallback(
		async ({
			workspaceId,
			source,
			shouldOpen,
		}: UnarchiveWorkspaceInput): Promise<boolean> => {
			const row = findWorkspaceRef.current(workspaceId);
			if (!row) return false;
			const name = row.name || row.branch;
			const hostUrl = cache.resolveHostUrl(row.hostId);
			if (!hostUrl) {
				toast.error(
					t({
						message: `Can't restore "${name}": its host is offline.`,
					}),
				);
				return false;
			}
			const reportsProgress = source === "workspaces-page";
			const toastId = `restore-${workspaceId}`;
			const progressTimer = reportsProgress
				? setTimeout(
						() =>
							toast.loading(t({ message: `Restoring "${name}"…` }), {
								id: toastId,
							}),
						RESTORE_PROGRESS_DELAY_MS,
					)
				: undefined;
			const captured = toHostWorkspaceRow(row);
			cache.upsertWorkspace({
				...captured,
				archivedAt: null,
				archiveReason: null,
			});
			try {
				await getHostServiceClientByUrl(hostUrl).workspace.unarchive.mutate({
					workspaceId,
					source,
				});
			} catch (error) {
				clearTimeout(progressTimer);
				cache.upsertWorkspace(captured);
				cache.invalidateHost(row.hostId);
				if (reportsProgress) {
					useArchivedRestoreFailures.getState().mark(workspaceId);
				}
				toast.error(
					t({
						message: `Failed to restore "${name}": ${errorMessage(error, t({ message: "Unknown error" }))}`,
					}),
					{
						id: toastId,
						...(reportsProgress && {
							duration: Number.POSITIVE_INFINITY,
							action: {
								label: t({ message: "Retry" }),
								onClick: () =>
									void unarchiveRef.current({ workspaceId, source }),
							},
						}),
					},
				);
				return false;
			}
			clearTimeout(progressTimer);
			if (shouldOpen?.()) {
				void navigateToWorkspace(workspaceId, navigate);
			} else if (reportsProgress) {
				toast.success(t({ message: `Restored "${name}"` }), {
					id: toastId,
					duration: RESTORED_TOAST_DURATION_MS,
					classNames: {
						cancelButton:
							"bg-secondary! text-secondary-foreground! hover:bg-secondary/80!",
						actionButton: "ms-1.5!",
					},
					cancel: {
						label: t({ message: "Undo" }),
						onClick: () => void archiveAgain(workspaceId),
					},
					action: {
						label: t({ message: "Open" }),
						onClick: () => void navigateToWorkspace(workspaceId, navigate),
					},
				});
			}
			return true;
		},
		[archiveAgain, cache, navigate, t],
	);
	const unarchiveRef = useRef(unarchive);
	unarchiveRef.current = unarchive;
	return unarchive;
}
