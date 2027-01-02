import { useIsFetching } from "@tanstack/react-query";
import { useSandboxWakesStore } from "@/hooks/useCloudWorkspaces/stores/sandboxWakesStore";
import { SANDBOX_WAKE_QUERY_KEY } from "@/hooks/useSandboxAccess";

/**
 * True from the start of a wake or restart of this cloud workspace until its
 * row shows the result. Only an open workspace is woken, so a list row reads
 * this and never starts a wake itself.
 */
export function useIsSandboxWaking(workspaceId: string): boolean {
	const unseen = useSandboxWakesStore((state) => workspaceId in state.byId);
	const fetching = useIsFetching({
		queryKey: [...SANDBOX_WAKE_QUERY_KEY, workspaceId],
		predicate: (query) => query.state.data === undefined,
	});
	return unseen || fetching > 0;
}
