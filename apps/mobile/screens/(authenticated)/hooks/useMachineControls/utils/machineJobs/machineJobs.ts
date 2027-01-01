import type { MachineSize } from "@superset/shared/billing";
import type { MutationStatus, QueryClient } from "@tanstack/react-query";

export const machineJobKey = (workspaceId: string) =>
	["cloud", "machine-job", workspaceId] as const;

export function isMachineBusy(
	queryClient: QueryClient,
	workspaceId: string,
): boolean {
	return (
		queryClient.isMutating({ mutationKey: machineJobKey(workspaceId) }) > 0
	);
}

/**
 * `failedSize`: the last job was a resize that failed. The server stores the
 * size before it restarts the box, so the box may not run at it yet.
 */
export function machineJobState(
	jobs: ReadonlyArray<{ status: MutationStatus; size?: MachineSize }>,
): {
	busy: boolean;
	pendingSize: MachineSize | null;
	failedSize: MachineSize | null;
} {
	const running = jobs.find((job) => job.status === "pending");
	const last = jobs.at(-1);
	return {
		busy: running !== undefined,
		pendingSize: running?.size ?? null,
		failedSize: last?.status === "error" ? (last.size ?? null) : null,
	};
}
