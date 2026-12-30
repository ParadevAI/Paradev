import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

// Without cancelRefetch: false an invalidation cancels the fetch already in
// flight, so polling a relay slower than the poll interval never gets an answer.
export function refreshHostsPresence(queryClient: QueryClient): Promise<void> {
	return queryClient.invalidateQueries(
		{ queryKey: ["hosts-presence"] },
		{ cancelRefetch: false },
	);
}

export function useRefreshHostsPresence(): () => Promise<void> {
	const queryClient = useQueryClient();
	return useCallback(() => refreshHostsPresence(queryClient), [queryClient]);
}
