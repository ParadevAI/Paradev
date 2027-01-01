import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Reads a query again after a change on the server. When the read fails, the
 * cached answer is known to be out of date, so it is dropped: the screen loads
 * again and can say that it could not check.
 */
export async function refetchOrReset<T>(
	queryClient: QueryClient,
	queryKey: QueryKey,
): Promise<T | undefined> {
	await queryClient.refetchQueries({ queryKey, exact: true });
	const state = queryClient.getQueryState<T>(queryKey);
	if (state?.status === "success") return state.data;
	void queryClient.resetQueries({ queryKey, exact: true });
	return undefined;
}
