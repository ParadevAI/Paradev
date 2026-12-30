import type { QueryClient } from "@tanstack/react-query";
import { refreshHostsPresence } from "@/screens/(authenticated)/(home)/home/hooks/useRefreshHostsPresence";

export async function refreshHost(queryClient: QueryClient): Promise<void> {
	await Promise.allSettled([
		refreshHostsPresence(queryClient),
		queryClient.refetchQueries({
			queryKey: ["host-service", "workspaces", "list"],
		}),
	]);
}
