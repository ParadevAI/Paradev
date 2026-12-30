import {
	QueryClient,
	QueryClientProvider,
	type QueryKey,
} from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

export type StoryQueryEntry =
	| { queryKey: QueryKey; data: unknown }
	| { queryKey: QueryKey; error: Error };

/**
 * A query client that holds fixed answers. A host-service query with a null
 * host URL never fetches, so the seeded entry is what the component shows.
 */
export function StoryQueryClientProvider({
	entries,
	children,
}: {
	entries: StoryQueryEntry[];
	children: ReactNode;
}) {
	const [client] = useState(() => {
		const queryClient = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		for (const entry of entries) {
			if ("data" in entry) {
				queryClient.setQueryData(entry.queryKey, entry.data);
				continue;
			}
			queryClient
				.getQueryCache()
				.build(queryClient, { queryKey: entry.queryKey })
				.setState({
					status: "error",
					error: entry.error,
					fetchStatus: "idle",
					errorUpdatedAt: 1,
					errorUpdateCount: 1,
					fetchFailureCount: 1,
					fetchFailureReason: entry.error,
				});
		}
		return queryClient;
	});
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
