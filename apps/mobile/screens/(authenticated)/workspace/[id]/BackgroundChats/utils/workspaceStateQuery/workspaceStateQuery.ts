import { TRPCClientError } from "@trpc/client";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { type WorkspaceState, workspaceState } from "../workspaceState";

const ANSWER_STALE_MS = 60_000;

/** How long to wait before the host is asked again. A state with no wait is asked once. */
export interface WorkspaceRecheck {
	failedMs: number;
	/** A box that is starting has no row for its workspace yet. */
	absentMs?: number;
	archivedMs?: number;
}

/** What one host says of a workspace now. The list of workspaces can be older than a deletion. */
export function workspaceStateQuery(
	host: { organizationId: string; machineId: string },
	workspaceId: string,
	recheck: WorkspaceRecheck,
) {
	return {
		queryKey: [
			"workspace-state",
			host.organizationId,
			host.machineId,
			workspaceId,
		],
		retry: false,
		networkMode: "always" as const,
		staleTime: ANSWER_STALE_MS,
		refetchInterval: (query: {
			state: { status: string; data?: WorkspaceState };
		}) => {
			if (query.state.status === "error") return recheck.failedMs;
			if (query.state.data === "absent") return recheck.absentMs ?? false;
			if (query.state.data === "archived") return recheck.archivedMs ?? false;
			return false;
		},
		queryFn: (): Promise<WorkspaceState> =>
			getHostServiceClientByUrl(
				hostServiceUrl(host.organizationId, host.machineId),
			)
				.workspace.get.query({ id: workspaceId })
				.then(workspaceState, (error: unknown) => {
					if (
						error instanceof TRPCClientError &&
						error.data?.code === "NOT_FOUND"
					)
						return "absent";
					throw error;
				}),
	};
}
