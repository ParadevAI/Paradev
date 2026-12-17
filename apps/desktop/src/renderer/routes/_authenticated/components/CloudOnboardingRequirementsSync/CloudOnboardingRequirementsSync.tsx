import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useCloudOnboardingOpenStore } from "renderer/routes/_authenticated/stores/cloudOnboardingOpenStore";
import { isCloudOnboardingDismissed } from "renderer/routes/_authenticated/utils/cloudOnboardingDismissed";
import { shouldOpenOnLaunch } from "./utils/shouldOpenOnLaunch";

const RECHECK_AFTER_MS = 5 * 60_000;

let launchChecked = false;

/**
 * Asks the API which cloud onboarding steps are met, on start, on window
 * focus and on organization switch. The API sends the activation funnel
 * events from this, once each, unless telemetry is off. On the first answer
 * after the app starts, it opens cloud onboarding for someone who needs it.
 */
export function CloudOnboardingRequirementsSync() {
	const organizationId = useActiveOrganizationId();
	const navigate = useNavigate();
	const onboardingOpen = useCloudOnboardingOpenStore((s) => s.open);
	const { data, refetch } = cloudTrpc.onboarding.requirements.useQuery(
		{ via: onboardingOpen ? "onboarding" : "product" },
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

	useEffect(() => {
		if (data === undefined || launchChecked) return;
		launchChecked = true;
		if (!shouldOpenOnLaunch(data, { dismissed: isCloudOnboardingDismissed() }))
			return;
		void navigate({
			to: "/new-workspace",
			search: { host: CLOUD_HOST_ID, onboarding: true },
		});
	}, [data, navigate]);

	return null;
}
