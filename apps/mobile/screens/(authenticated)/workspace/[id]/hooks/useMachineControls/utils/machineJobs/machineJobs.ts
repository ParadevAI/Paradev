import type { QueryClient } from "@tanstack/react-query";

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
