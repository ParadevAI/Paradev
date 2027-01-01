import type { RouterOutputs } from "@superset/trpc";
import { useQuery } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useEffect } from "react";
import { useSession } from "@/lib/auth/client";
import { retryUnlessForbidden } from "@/lib/query";
import { useRealtimeConnected } from "@/lib/realtime";
import { pruneSandboxAccess } from "@/lib/sandbox-access";
import { apiClient } from "@/lib/trpc/client";
import { withPendingCloudMoves } from "../useCloudWorkspaceActions/pendingCloudMoves";
import { reviveCloudWorkspaceRows } from "./reviveCloudWorkspaceRow";
import {
	pendingRowDone,
	usePendingCloudCreatesStore,
	withPendingCloudCreates,
} from "./stores/pendingCloudCreatesStore";
import { useSandboxWakesStore } from "./stores/sandboxWakesStore";

export type CloudWorkspaceRow = RouterOutputs["cloudWorkspace"]["list"][number];

/**
 * Someone is watching a provisioning row, so poll like it: a warm sandbox is
 * up in about a second, and this poll is the longest part of the wait between
 * pressing create and the workspace opening.
 */
const PROVISIONING_POLL_MS = 1_000;
const IDLE_POLL_MS = 30_000;

const NO_ROWS: CloudWorkspaceRow[] = [];

export function getCloudWorkspacesQueryKey(organizationId: string | null) {
	return ["cloud", "cloudWorkspace", "list", organizationId] as const;
}

export interface CloudWorkspacesValue {
	workspaces: CloudWorkspaceRow[];
	organizationId: string | null;
	/** True once the list answered. */
	isReady: boolean;
	/** The list could not be read and nothing is saved. */
	failed: boolean;
}

/**
 * Every cloud workspace in the active organization, including the ones still
 * provisioning and the ones that failed: the row exists from the moment create
 * returns, and both the home list and the workspace screen render it long
 * before a sandbox is behind it.
 *
 * The API refuses accounts without cloud access: a FORBIDDEN answer is "no
 * cloud workspaces", not an error to show.
 */
export function useCloudWorkspaces(): CloudWorkspacesValue {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const realtimeConnected = useRealtimeConnected();

	const query = useQuery({
		queryKey: getCloudWorkspacesQueryKey(organizationId),
		enabled: organizationId !== null,
		networkMode: "always" as const,
		retry: retryUnlessForbidden,
		refetchInterval: (current) =>
			current.state.data?.some((row) => row.status === "provisioning")
				? PROVISIONING_POLL_MS
				: realtimeConnected && current.state.status !== "error"
					? false
					: IDLE_POLL_MS,
		select: reviveCloudWorkspaceRows,
		queryFn: async (): Promise<CloudWorkspaceRow[]> => {
			if (!organizationId) return NO_ROWS;
			try {
				return withPendingCloudMoves(
					"active",
					withPendingCloudCreates(
						await apiClient.cloudWorkspace.list.query({ organizationId }),
						organizationId,
					),
				);
			} catch (error) {
				if (
					error instanceof TRPCClientError &&
					error.data?.code === "FORBIDDEN"
				) {
					return NO_ROWS;
				}
				throw error;
			}
		},
	});

	// Whatever the list stops naming loses its credentials: an org switch or a
	// FORBIDDEN answer lands here as a new (possibly empty) list and clears the
	// grants the previous one earned. Losing the scope entirely on sign-out
	// disables the query, so that case prunes explicitly rather than waiting
	// for data that will never come.
	const rows = query.data;
	const hasScope = organizationId !== null;
	useEffect(() => {
		if (!hasScope) {
			pruneSandboxAccess(new Set());
			return;
		}
		if (!rows) return;
		pruneSandboxAccess(new Set(rows.map((row) => row.id)));
	}, [hasScope, rows]);

	const created = usePendingCloudCreatesStore((state) =>
		Object.keys(state.byId)
			.filter((id) => state.byId[id]?.created && state.byId[id]?.row)
			.join(),
	);
	useEffect(() => {
		if (!rows || !created) return;
		const { byId, put } = usePendingCloudCreatesStore.getState();
		for (const row of rows)
			if (pendingRowDone(byId[row.id], true)) put(row.id, { row: null });
	}, [rows, created]);

	const woken = useSandboxWakesStore((state) =>
		Object.keys(state.byId)
			.filter((id) => state.byId[id] === "answered")
			.join(),
	);
	useEffect(() => {
		if (!rows || !woken) return;
		const { byId, end } = useSandboxWakesStore.getState();
		for (const row of rows)
			if (byId[row.id] === "answered" && row.status !== "asleep") end(row.id);
	}, [rows, woken]);

	return {
		workspaces: query.data ?? NO_ROWS,
		organizationId,
		isReady: organizationId === null || query.isSuccess || query.isError,
		failed: query.isLoadingError,
	};
}
