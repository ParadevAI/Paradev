import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** For a launch that must not wait: the last known setting, or off while it has never loaded. */
export function knownAcpChatEnabled(
	queryClient: QueryClient,
	query: {
		queryKey: QueryKey;
		queryFn: () => Promise<{ experimentalChat: boolean }>;
	},
): boolean {
	const settings = queryClient.getQueryData<{ experimentalChat: boolean }>(
		query.queryKey,
	);
	if (!settings) void queryClient.prefetchQuery(query);
	return settings?.experimentalChat === true;
}
