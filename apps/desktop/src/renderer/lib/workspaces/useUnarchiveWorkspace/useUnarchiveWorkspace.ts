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

export type UnarchiveWorkspaceSource =
	inferRouterInputs<AppRouter>["workspaceCleanup"]["unarchive"]["source"];

export interface UnarchiveWorkspaceInput {
	workspaceId: string;
	source: UnarchiveWorkspaceSource;
	/** Asked once the host has restored the workspace: navigate to it? */
	shouldOpen?: () => boolean;
}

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

	return useCallback(
		async ({ workspaceId, source, shouldOpen }: UnarchiveWorkspaceInput) => {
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
			const captured = toHostWorkspaceRow(row);
			cache.upsertWorkspace({
				...captured,
				archivedAt: null,
				archiveReason: null,
			});
			try {
				await getHostServiceClientByUrl(
					hostUrl,
				).workspaceCleanup.unarchive.mutate({ workspaceId, source });
			} catch (error) {
				cache.upsertWorkspace(captured);
				cache.invalidateHost(row.hostId);
				toast.error(
					t({
						message: `Failed to restore "${name}": ${errorMessage(error, t({ message: "Unknown error" }))}`,
					}),
				);
				return false;
			}
			if (shouldOpen?.()) {
				void navigateToWorkspace(workspaceId, navigate);
			} else if (source === "workspaces-page") {
				// Undo just puts the row back where it was; the deep-link state
				// re-renders as the workspace itself. Only the Archived view
				// leaves the user somewhere else, so only it offers Open.
				toast(t({ message: `Restored "${name}"` }), {
					id: `restore-${workspaceId}`,
					action: {
						label: t({ message: "Open" }),
						onClick: () => void navigateToWorkspace(workspaceId, navigate),
					},
				});
			}
			return true;
		},
		[cache, navigate, t],
	);
}
