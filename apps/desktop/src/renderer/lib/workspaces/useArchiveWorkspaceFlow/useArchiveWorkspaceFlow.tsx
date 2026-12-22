import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { AppRouter } from "@superset/host-service";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useMatchRoute, useNavigate, useRouter } from "@tanstack/react-router";
import type { inferRouterInputs } from "@trpc/server";
import { createElement, useCallback, useRef } from "react";
import { LuArchive } from "react-icons/lu";
import type { HostWorkspaceItem } from "renderer/hooks/host-workspaces/useHostWorkspaces";
import { toHostWorkspaceRow } from "renderer/hooks/host-workspaces/useHostWorkspaces/useHostWorkspaces.utils";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useNavigateAwayFromWorkspace } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useNavigateAwayFromWorkspace";
import { navigateToWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/workspace-navigation";
import {
	BUILT_IN_VIEW_ARCHIVED,
	useWorkspacesFilterStore,
} from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useDeleteWorkspaceIntent } from "renderer/stores/delete-workspace-intent";
import { useUndoStack } from "renderer/stores/undo-stack";
import {
	type UnarchiveWorkspaceInput,
	useUnarchiveWorkspace,
} from "../useUnarchiveWorkspace";

type WorkspaceInputs = inferRouterInputs<AppRouter>["workspace"];

export type ArchiveWorkspaceSource = WorkspaceInputs["archive"]["source"];

/** Shorter than the host's 60 s terminal suspend grace. */
const ARCHIVE_TOAST_DURATION_MS = 8_000;

export interface UseArchiveWorkspaceFlow {
	/** Resolves to the ids that were archived. Skips cloud workspaces. */
	archiveWorkspaces: (input: {
		workspaceIds: string[];
		/** The whole request, cloud ids included: never a navigation target. */
		batchWorkspaceIds?: ReadonlySet<string>;
		source: ArchiveWorkspaceSource;
	}) => Promise<string[]>;
	unarchiveWorkspace: (input: UnarchiveWorkspaceInput) => Promise<boolean>;
}

function archiveToastId(workspaceIds: string[]): string {
	return `archive-${workspaceIds.join(",")}`;
}

/** Every entry point reaches this through ArchiveWorkspaceMount. */
export function useArchiveWorkspaceFlow(): UseArchiveWorkspaceFlow {
	const { t } = useLingui();
	const navigate = useNavigate();
	const matchRoute = useMatchRoute();
	const router = useRouter();
	const { findWorkspace, cache } = useHostWorkspaces();
	const { navigateAwayFromWorkspace } = useNavigateAwayFromWorkspace();

	const findWorkspaceRef = useRef(findWorkspace);
	findWorkspaceRef.current = findWorkspace;
	const findRow = useCallback(
		(workspaceId: string): HostWorkspaceItem | undefined =>
			findWorkspaceRef.current(workspaceId),
		[],
	);

	const openArchivedView = useCallback(() => {
		// The page reads its search params once per mount, so the store is set too.
		useWorkspacesFilterStore.getState().applyView(BUILT_IN_VIEW_ARCHIVED);
		void navigate({
			to: "/workspaces",
			search: { tab: BUILT_IN_VIEW_ARCHIVED },
		});
	}, [navigate]);

	const unarchiveWorkspace = useUnarchiveWorkspace();

	const archiveWorkspaces = useCallback<
		UseArchiveWorkspaceFlow["archiveWorkspaces"]
	>(
		async ({ workspaceIds, batchWorkspaceIds, source }) => {
			const targets: { row: HostWorkspaceItem; hostUrl: string }[] = [];
			let offline = 0;
			let unarchivable = 0;
			for (const workspaceId of new Set(workspaceIds)) {
				const row = findRow(workspaceId);
				if (!row || row.archivedAt != null) continue;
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
			const workspaceMatch = matchRoute({
				to: "/workspace/$workspaceId",
				fuzzy: true,
			});
			const activeWorkspaceId =
				workspaceMatch !== false && ids.includes(workspaceMatch.workspaceId)
					? workspaceMatch.workspaceId
					: null;
			const navigatedTo = activeWorkspaceId
				? navigateAwayFromWorkspace(
						activeWorkspaceId,
						new Set([...ids, ...(batchWorkspaceIds ?? [])]),
					)
				: null;
			const isStillWhereArchiveLeftUs = () => {
				if (!navigatedTo) return false;
				const { pathname } = router.state.location;
				return navigatedTo.kind === "workspace"
					? pathname.startsWith(`/workspace/${navigatedTo.workspaceId}`)
					: pathname === "/new-workspace";
			};

			const archivedAt = Date.now();
			const captured = new Map(
				targets.map(({ row }) => [row.id, toHostWorkspaceRow(row)] as const),
			);
			for (const row of captured.values()) {
				cache.upsertWorkspace({ ...row, archivedAt, archiveReason: "user" });
			}

			const settled = await Promise.allSettled(
				targets.map(({ row, hostUrl }) =>
					getHostServiceClientByUrl(hostUrl).workspace.archive.mutate({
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
			if (
				activeWorkspaceId &&
				!archived.some((row) => row.id === activeWorkspaceId) &&
				isStillWhereArchiveLeftUs()
			) {
				void navigateToWorkspace(activeWorkspaceId, navigate, {
					replace: true,
				});
			}
			// Hosts older than archive can still delete.
			const [onlyNeedsUpdate] = needHostUpdate;
			if (onlyNeedsUpdate && targets.length === 1) {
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
				const mayOpen = isStillWhereArchiveLeftUs();
				for (const workspaceId of archivedIds) {
					void unarchiveWorkspace({
						workspaceId,
						source: "undo-toast",
						shouldOpen: () =>
							mayOpen &&
							workspaceId === activeWorkspaceId &&
							isStillWhereArchiveLeftUs(),
					});
				}
			};
			const clearUndoable = () => useUndoStack.getState().remove(undoEntryId);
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
			router,
			navigate,
			t,
		],
	);

	return { archiveWorkspaces, unarchiveWorkspace };
}
