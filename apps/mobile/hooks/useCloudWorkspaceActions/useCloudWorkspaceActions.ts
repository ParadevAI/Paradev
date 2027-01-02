import type { MachineSize } from "@superset/shared/billing";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getArchivedCloudWorkspacesQueryKey } from "@/hooks/useArchivedCloudWorkspaces";
import { useBoxPressureStore } from "@/hooks/useBoxPressure";
import { useClearWorkspaceDraft } from "@/hooks/useClearWorkspaceDraft";
import {
	type CloudWorkspaceRow,
	getCloudWorkspacesQueryKey,
} from "@/hooks/useCloudWorkspaces";
import { useSandboxWakesStore } from "@/hooks/useCloudWorkspaces/stores/sandboxWakesStore";
import { SANDBOX_WAKE_QUERY_KEY } from "@/hooks/useSandboxAccess";
import { useSession } from "@/lib/auth/client";
import { clearSandboxAccess } from "@/lib/sandbox-access";
import { apiClient } from "@/lib/trpc/client";
import {
	beginCloudMove,
	endCloudMove,
	withPendingCloudMoves,
} from "./pendingCloudMoves";

const LIST_KEY = ["cloud", "cloudWorkspace", "list"];
/** A restart answers only when the box is up; it must not hold a batch. */
const ALONE = { context: { skipBatch: true } };

/**
 * Every change to a cloud workspace goes to the API, not the
 * sandbox: the cloud row owns the name (the sandbox's copy is scratch), and the
 * API is what stops the sandbox and later deletes it.
 */
export function useCloudWorkspaceActions() {
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const clearDraft = useClearWorkspaceDraft();

	const invalidate = useCallback(
		() => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
		[queryClient],
	);

	const rename = useCallback(
		async (id: string, name: string) => {
			await apiClient.cloudWorkspace.rename.mutate({ id, name });
			await invalidate();
		},
		[invalidate],
	);

	/** Moves the row between the active and archived lists before the API answers. */
	const move = useCallback(
		(id: string, to: "archived" | "active") => {
			const active = getCloudWorkspacesQueryKey(organizationId);
			const archived = getArchivedCloudWorkspacesQueryKey(organizationId);
			const [from, into] =
				to === "archived" ? [active, archived] : [archived, active];
			const row = queryClient
				.getQueryData<CloudWorkspaceRow[]>(from)
				?.find((candidate) => candidate.id === id);
			queryClient.setQueryData<CloudWorkspaceRow[]>(from, (rows) =>
				rows?.filter((candidate) => candidate.id !== id),
			);
			if (!row) return;
			const moved: CloudWorkspaceRow =
				to === "archived"
					? {
							...row,
							status: "archived",
							deletedAt: new Date(),
							sandboxUrl: null,
						}
					: {
							...row,
							status: "provisioning",
							deletedAt: null,
							sandboxUrl: null,
						};
			beginCloudMove(to, moved);
			queryClient.setQueryData<CloudWorkspaceRow[]>(into, (rows) => [
				moved,
				...(rows ?? []).filter((candidate) => candidate.id !== id),
			]);
		},
		[organizationId, queryClient],
	);

	const archive = useCallback(
		async (id: string) => {
			await queryClient.cancelQueries({ queryKey: LIST_KEY });
			move(id, "archived");
			try {
				await apiClient.cloudWorkspace.delete.mutate({ id });
				clearSandboxAccess(id);
				clearDraft(id);
			} finally {
				endCloudMove(id);
				await invalidate();
			}
		},
		[clearDraft, invalidate, move, queryClient],
	);

	const unarchive = useCallback(
		async (id: string) => {
			await queryClient.cancelQueries({ queryKey: LIST_KEY });
			move(id, "active");
			try {
				await apiClient.cloudWorkspace.unarchive.mutate({ id });
			} finally {
				endCloudMove(id);
				await invalidate();
			}
		},
		[invalidate, move, queryClient],
	);

	/** A failed row can only start again from the archive, which keeps its name, base branch and drive. */
	const retry = useCallback(
		async (id: string) => {
			await queryClient.cancelQueries({ queryKey: LIST_KEY });
			const key = getCloudWorkspacesQueryKey(organizationId);
			const row = queryClient
				.getQueryData<CloudWorkspaceRow[]>(key)
				?.find((candidate) => candidate.id === id);
			if (row) {
				const starting: CloudWorkspaceRow = {
					...row,
					status: "provisioning",
					failureReason: null,
					failedAt: null,
				};
				beginCloudMove("active", starting);
				queryClient.setQueryData<CloudWorkspaceRow[]>(
					key,
					(rows) => rows && withPendingCloudMoves("active", rows),
				);
			}
			try {
				await apiClient.cloudWorkspace.delete.mutate({ id });
				clearSandboxAccess(id);
				await apiClient.cloudWorkspace.unarchive.mutate({ id });
			} finally {
				endCloudMove(id);
				await invalidate();
			}
		},
		[invalidate, organizationId, queryClient],
	);

	const sleep = useCallback(
		async (id: string) => {
			useSandboxWakesStore.getState().end(id);
			try {
				await apiClient.cloudWorkspace.sleep.mutate({ id }, ALONE);
			} finally {
				await invalidate();
			}
		},
		[invalidate],
	);

	/** The box can come back on a new address; the open workspace asks for it. */
	const refreshAccess = useCallback(
		(id: string) =>
			queryClient.invalidateQueries({
				queryKey: [...SANDBOX_WAKE_QUERY_KEY, id],
			}),
		[queryClient],
	);

	const restart = useCallback(
		async (id: string) => {
			const { put, end } = useSandboxWakesStore.getState();
			put(id, "restarting");
			try {
				await apiClient.cloudWorkspace.restart.mutate({ id }, ALONE);
				put(id, "answered");
				void refreshAccess(id);
			} catch (error) {
				end(id);
				throw error;
			} finally {
				await invalidate();
			}
		},
		[invalidate, refreshAccess],
	);

	const resize = useCallback(
		async (
			id: string,
			machineSize: MachineSize,
			{ asleep }: { asleep: boolean },
		) => {
			const { beginResize, endResize } = useBoxPressureStore.getState();
			const { put, end } = useSandboxWakesStore.getState();
			beginResize(id);
			if (!asleep) put(id, "restarting");
			let resized = false;
			try {
				const result = await apiClient.cloudWorkspace.setMachineSize.mutate(
					{ id, machineSize },
					ALONE,
				);
				resized = true;
				if (result.running) put(id, "answered");
				else end(id);
				if (result.restarted) void refreshAccess(id);
				return result;
			} catch (error) {
				end(id);
				throw error;
			} finally {
				await invalidate();
				// The API stores the size first, so a resize that failed can still have changed it.
				const row = queryClient
					.getQueryData<CloudWorkspaceRow[]>(
						getCloudWorkspacesQueryKey(organizationId),
					)
					?.find((candidate) => candidate.id === id);
				endResize(id, resized || row?.machineSize === machineSize);
			}
		},
		[invalidate, organizationId, queryClient, refreshAccess],
	);

	return { rename, archive, unarchive, retry, sleep, restart, resize };
}
