import { cloudWorkspacesEnabled } from "@superset/shared/billing";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useQuery } from "@tanstack/react-query";
import { useFeatureFlag } from "posthog-react-native";
import { useSession } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";

/** Whether the active organization has cloud workspaces; false until it loads. */
export function useCloudWorkspacesEnabled(): boolean {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const flag = Boolean(useFeatureFlag(FEATURE_FLAGS.CLOUD_WORKSPACES));
	const { data: activePlan } = useQuery({
		queryKey: ["cloud", "billing", "activePlan", organizationId],
		queryFn: () => apiClient.billing.activePlan.query(),
		enabled: organizationId !== null,
		staleTime: 30_000,
	});
	const ownPlan =
		activePlan?.organizationId === organizationId ? activePlan : undefined;
	return cloudWorkspacesEnabled(ownPlan, flag) === true;
}
