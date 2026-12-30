import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/trpc/client";

export function getEnvironmentUsageQueryKey(organizationId: string) {
	return ["cloud", "billing", "environmentUsage", organizationId] as const;
}

/** The plan's environment limit once reached. The API refuses a create past it, so a failed read blocks nothing. */
export function useEnvironmentLimit(organizationId: string) {
	const { data, isPending } = useQuery({
		queryKey: getEnvironmentUsageQueryKey(organizationId),
		queryFn: () => apiClient.billing.environmentUsage.query(),
	});
	const reached =
		data && data.limit !== null && data.used >= data.limit
			? { used: data.used, limit: data.limit }
			: null;
	return { reached, isPending };
}
