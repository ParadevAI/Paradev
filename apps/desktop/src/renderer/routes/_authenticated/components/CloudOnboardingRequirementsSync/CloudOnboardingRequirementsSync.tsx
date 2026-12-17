import { useEffect } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

const RECHECK_AFTER_MS = 5 * 60_000;

/**
 * Asks the API which cloud onboarding steps are met, on start, on window
 * focus and on organization switch. The API sends the activation funnel
 * events from this, once each, unless telemetry is off.
 */
export function CloudOnboardingRequirementsSync() {
	const organizationId = useActiveOrganizationId();
	const { refetch } = cloudTrpc.onboarding.requirements.useQuery(
		{ via: "product" },
		{
			enabled: !!organizationId,
			staleTime: RECHECK_AFTER_MS,
			refetchOnWindowFocus: true,
			retry: false,
		},
	);

	useEffect(() => {
		if (organizationId) void refetch();
	}, [organizationId, refetch]);

	return null;
}
