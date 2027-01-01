import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/trpc/client";

export function getEnvironmentUsageQueryKey(organizationId: string) {
	return ["cloud", "billing", "environmentUsage", organizationId] as const;
}

/** How many environments the organization has, and its plan's limit. */
export function useEnvironmentUsage(organizationId: string) {
	return useQuery({
		queryKey: getEnvironmentUsageQueryKey(organizationId),
		queryFn: () => apiClient.billing.environmentUsage.query(),
	});
}
