import { planIncludesCloudWorkspaces } from "@superset/shared/billing";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";

/** Whether the active organization's plan includes cloud workspaces; false until it loads. */
export function useCloudWorkspacesEnabled(): boolean {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const { data: activePlan } = useQuery({
		queryKey: ["cloud", "billing", "activePlan", organizationId],
		queryFn: () => apiClient.billing.activePlan.query(),
		enabled: organizationId !== null,
		staleTime: 30_000,
	});
	return (
		activePlan?.organizationId === organizationId &&
		planIncludesCloudWorkspaces(activePlan.planTier)
	);
}
