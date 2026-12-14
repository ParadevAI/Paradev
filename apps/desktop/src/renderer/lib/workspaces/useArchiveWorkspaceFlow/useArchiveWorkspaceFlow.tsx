import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { AppRouter } from "@superset/host-service";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useMatchRoute, useNavigate } from "@tanstack/react-router";
import type { inferRouterInputs } from "@trpc/server";
import { createElement, useCallback, useRef } from "react";
import { LuArchive } from "react-icons/lu";
import type { HostWorkspaceItem } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import { toHostWorkspaceRow } from "renderer/hooks/host-workspaces/useHostWorkspaces/useHostWorkspaces.utils";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useNavigateAwayFromWorkspace } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useNavigateAwayFromWorkspace";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useDeleteWorkspaceIntent } from "renderer/stores/delete-workspace-intent";
import { useUndoStack } from "renderer/stores/undo-stack";

type WorkspaceCleanupInputs = inferRouterInputs<AppRouter>["workspaceCleanup"];

/** The host owns these enums (packages/host-service/src/workspaces/archive-sources.ts);
 * analytics fire host-side with the value. Derived from the router so a new
 * source is one edit, not two. */
export type ArchiveWorkspaceSource =
	WorkspaceCleanupInputs["archive"]["source"];
export type UnarchiveWorkspaceSource =
	WorkspaceCleanupInputs["unarchive"]["source"];

/** Longer than a slip needs, shorter than the host's suspend grace (60s),
 * so an Undo inside the toast always gets the very same terminals back. */
const ARCHIVE_TOAST_DURATION_MS = 8_000;

export interface UseArchiveWorkspaceFlow {
	/**
	 * Archive one or many workspaces: instant, optimistic, no confirmation,
	 * one undo toast. Cloud workspaces are skipped (they have their own
	 * archive). Resolves to the ids that were actually archived.
	 */
	archiveWorkspaces: (input: {
		workspaceIds: string[];
		/** The whole request, cloud ids included: never a navigation target. */
		batchWorkspaceIds?: ReadonlySet<string>;
		source: ArchiveWorkspaceSource;
	}) => Promise<string[]>;
	/**
	 * Restore an archived workspace. `open` navigates to it on success
	 * (Undo of the workspace the user was looking at); otherwise a
	 * `Restored` toast offers Open. Resolves true once restored.
	 */
	unarchiveWorkspace: (input: {
		workspaceId: string;
		source: UnarchiveWorkspaceSource;
		open?: boolean;
	}) => Promise<boolean>;
}

function archiveToastId(workspaceIds: string[]): string {
	// Keyed by workspace so rapid archive → undo → archive replaces one toast
	// instead of stacking; a bulk batch keys on its whole id set.
	return `archive-${workspaceIds.join(",")}`;
}

/**
 * The single archive/unarchive flow. Every entry point reaches it through
 * ArchiveWorkspaceMount (see archive-workspace-intent); the Archived view
 * and the deep-link archived state call `unarchiveWorkspace` directly.
 *
 * Archiving sets one flag on the host and nothing else — terminals keep
 * running through the undo window — so the renderer side is: navigate away
 * if the workspace is open, patch the cache optimistically, call the host,
 * and on failure put the captured pre-mutation row back (then invalidate;
 * invalidation alone would leave the workspace vanished until a refetch).
 * Sidebar sections, pins, and pane layouts are deliberately untouched:
 * leaving them alone is what makes Undo restore the workspace exactly.
 */
export function useArchiveWorkspaceFlow(): UseArchiveWorkspaceFlow {
	const { t } = useLingui();
	const navigate = useNavigate();
	const matchRoute = useMatchRoute();
	const { findWorkspace, cache } = useHostWorkspaces();
	const { navigateAwayFromWorkspace } = useNavigateAwayFromWorkspace();

	// Resolved imperatively at call time (not bound to one id at render): the
	// hotkey, the palette, and bulk selection only know the ids when they
	// fire. Through a ref so a callback captured earlier — the undo toast's
	// onClick, seconds after the archive — reads the row as it is NOW (with
	// its archive stamp), not as the list stood when the toast was raised;
	// otherwise a failed undo would "roll back" to the pre-archive row and
	// resurrect the workspace as live.
	const findWorkspaceRef = useRef(findWorkspace);
	findWorkspaceRef.current = findWorkspace;
	const findRow = useCallback(
		(workspaceId: string): HostWorkspaceItem | undefined =>
			findWorkspaceRef.current(workspaceId),
		[],
	);

	const openArchivedView = useCallback(() => {
		void navigate({ to: "/workspaces", search: { archived: true } });
	}, [navigate]);

	const unarchiveWorkspace = useCallback<
		UseArchiveWorkspaceFlow["unarchiveWorkspace"]
	>(
		async ({ workspaceId, source, open = false }) => {
			const row = findRow(workspaceId);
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
			if (open) {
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
		[findRow, cache, navigate, t],
	);

	const archiveWorkspaces = useCallback<
		UseArchiveWorkspaceFlow["archiveWorkspaces"]
	>(
		async ({ workspaceIds, batchWorkspaceIds, source }) => {
			const targets: { row: HostWorkspaceItem; hostUrl: string }[] = [];
			let offline = 0;
			let unarchivable = 0;
			for (const workspaceId of new Set(workspaceIds)) {
				const row = findRow(workspaceId);
				// Already archived, or a tombstone: nothing to put away.
				if (!row || row.archivedAt != null) continue;
				// Cloud sandboxes archive through the cloud API instead.
				if (cache.isSandboxHost(row.hostId)) {
					unarchivable += 1;
					continue;
				}
				const hostUrl = cache.resolveHostUrl(row.hostId);
				if (!hostUrl) {
					offline += 1;
					continue;
				}
				targets.push({ row, hostUrl });
			}
			// Every entry point hides Archive for these, but a request that
			// still arrives (a stale menu, a future caller) must not end in
			// silence.
			if (unarchivable > 0 && targets.length === 0 && offline === 0) {
				toast.error(
					t({ message: "Cloud workspaces archive from the cloud list." }),
				);
			}
			if (offline > 0) {
				toast.error(
					t({
						message: plural(offline, {
							one: "Can't archive # workspace: its host is offline.",
							other: "Can't archive # workspaces: their hosts are offline.",
						}),
					}),
				);
			}
			if (targets.length === 0) return [];

			const ids = targets.map(({ row }) => row.id);
			// Leave a dead route before the row vanishes from the sidebar; the
			// whole batch is excluded from the sibling search so a bulk archive
			// can't land the user on another workspace it is about to archive.
			const workspaceMatch = matchRoute({
				to: "/workspace/$workspaceId",
				fuzzy: true,
			});
			const activeWorkspaceId =
				workspaceMatch !== false && ids.includes(workspaceMatch.workspaceId)
					? workspaceMatch.workspaceId
					: null;
			if (activeWorkspaceId) {
				navigateAwayFromWorkspace(
					activeWorkspaceId,
					new Set([...ids, ...(batchWorkspaceIds ?? [])]),
				);
			}

			const archivedAt = Date.now();
			const captured = new Map(
				targets.map(({ row }) => [row.id, toHostWorkspaceRow(row)] as const),
			);
			for (const row of captured.values()) {
				cache.upsertWorkspace({ ...row, archivedAt, archiveReason: "user" });
			}

			const settled = await Promise.allSettled(
				targets.map(({ row, hostUrl }) =>
					getHostServiceClientByUrl(hostUrl).workspaceCleanup.archive.mutate({
						workspaceId: row.id,
						source,
					}),
				),
			);

			const archived: HostWorkspaceItem[] = [];
			const failedHosts = new Set<string>();
			const needHostUpdate: HostWorkspaceItem[] = [];
			settled.forEach((result, index) => {
				const target = targets[index];
				if (!target) return;
				if (result.status === "fulfilled") {
					archived.push(target.row);
					return;
				}
				const previous = captured.get(target.row.id);
				if (previous) cache.upsertWorkspace(previous);
				failedHosts.add(target.row.hostId);
				if (isMissingProcedureError(result.reason)) {
					needHostUpdate.push(target.row);
					return;
				}
				const name = target.row.name || target.row.branch;
				toast.error(
					t({
						message: `Failed to archive "${name}": ${errorMessage(result.reason, t({ message: "Unknown error" }))}`,
					}),
				);
			});
			for (const hostId of failedHosts) cache.invalidateHost(hostId);
			// Hosts older than archive can still delete.
			const [onlyNeedsUpdate, ...moreNeedUpdate] = needHostUpdate;
			if (onlyNeedsUpdate && moreNeedUpdate.length === 0) {
				useDeleteWorkspaceIntent.getState().request({
					workspaceId: onlyNeedsUpdate.id,
					workspaceName: onlyNeedsUpdate.name || onlyNeedsUpdate.branch,
				});
			} else if (needHostUpdate.length > 0) {
				toast.error(
					t({ message: "Update the host to archive its workspaces." }),
				);
			}
			if (archived.length === 0) return [];

			const archivedIds = archived.map((row) => row.id);
			const toastId = archiveToastId(archivedIds);
			const undoEntryId = `archive-workspaces:${archivedIds.join(",")}`;
			const undo = () => {
				useUndoStack.getState().remove(undoEntryId);
				toast.dismiss(toastId);
				for (const workspaceId of archivedIds) {
					void unarchiveWorkspace({
						workspaceId,
						source: "undo-toast",
						// Undo puts the user back where they were.
						open: workspaceId === activeWorkspaceId,
					});
				}
			};
			const clearUndoable = () => useUndoStack.getState().remove(undoEntryId);
			// Same toast as a cloud archive: View opens the archived list, where
			// a workspace can be unarchived or deleted for good.
			toast(
				archived.length === 1
					? t({ message: "Workspace archived" })
					: t({
							message: plural(archived.length, {
								one: "# workspace archived",
								other: "# workspaces archived",
							}),
						}),
				{
					id: toastId,
					duration: ARCHIVE_TOAST_DURATION_MS,
					icon: createElement(LuArchive, { className: "size-4" }),
					classNames: {
						cancelButton:
							"bg-secondary! text-secondary-foreground! hover:bg-secondary/80!",
						actionButton: "ms-1.5!",
					},
					cancel: {
						label: t({ message: "View" }),
						onClick: () => {
							clearUndoable();
							openArchivedView();
						},
					},
					action: { label: t({ message: "Undo" }), onClick: undo },
					onDismiss: clearUndoable,
					onAutoClose: clearUndoable,
				},
			);
			useUndoStack.getState().push({ id: undoEntryId, undo });
			return archivedIds;
		},
		[
			findRow,
			cache,
			matchRoute,
			navigateAwayFromWorkspace,
			openArchivedView,
			unarchiveWorkspace,
			t,
		],
	);

	return { archiveWorkspaces, unarchiveWorkspace };
}
