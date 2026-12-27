export const TERMINALS_REFETCH_INTERVAL_MS = 5_000;

export function getHostTerminalsQueryKey(
	machineId: string | null,
	workspaceId?: string,
) {
	return workspaceId
		? (["host-terminals", "list", machineId, workspaceId] as const)
		: (["host-terminals", "list", machineId] as const);
}

/**
 * Each subscriber runs its own poll timer, so a screen that another screen
 * covers must stop asking: it keeps its rows and asks again when uncovered.
 */
export function hostTerminalsQueryOptions<Data>({
	machineId,
	workspaceId,
	refetchIntervalMs = TERMINALS_REFETCH_INTERVAL_MS,
	polling,
	placeholderData,
	queryFn,
}: {
	machineId: string;
	workspaceId?: string;
	refetchIntervalMs?: number;
	polling: boolean;
	placeholderData?: Data;
	queryFn: () => Promise<Data>;
}) {
	return {
		queryKey: getHostTerminalsQueryKey(machineId, workspaceId),
		placeholderData,
		enabled: polling,
		refetchInterval: refetchIntervalMs,
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: false,
		retry: 1,
		networkMode: "always" as const,
		queryFn,
	};
}
