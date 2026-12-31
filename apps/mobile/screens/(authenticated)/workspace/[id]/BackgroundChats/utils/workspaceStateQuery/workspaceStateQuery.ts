import { TRPCClientError } from "@trpc/client";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { type WorkspaceState, workspaceState } from "../workspaceState";

const ANSWER_STALE_MS = 60_000;

/** What one host says of a workspace now. The list of workspaces can be older than a deletion. */
export function workspaceStateQuery(
	host: { organizationId: string; machineId: string },
	workspaceId: string,
	failedRecheckMs: number,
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
		refetchInterval: (query: { state: { status: string } }) =>
			query.state.status === "error" ? failedRecheckMs : false,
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
