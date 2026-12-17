import { useIsFetching } from "@tanstack/react-query";
import { SANDBOX_WAKE_QUERY_KEY } from "@/hooks/useSandboxAccess";

/**
 * True while a wake for this cloud workspace is in flight and has not
 * answered since it last fell asleep. Only an open workspace is woken, so a
 * list row reads this and never starts a wake itself.
 */
export function useIsSandboxWaking(workspaceId: string): boolean {
	return (
		useIsFetching({
			queryKey: [...SANDBOX_WAKE_QUERY_KEY, workspaceId],
			predicate: (query) => query.state.data === undefined,
		}) > 0
	);
}
