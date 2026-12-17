import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import { useCloudOnboardingOpenStore } from "renderer/routes/_authenticated/stores/cloudOnboardingOpenStore";
import { isCloudOnboardingDismissed } from "renderer/routes/_authenticated/utils/cloudOnboardingDismissed";
import { onboardingOpenTrigger } from "./utils/onboardingOpenTrigger";

const RECHECK_AFTER_MS = 5 * 60_000;

let launchChecked = false;
const eligibleByOrganization = new Map<string, boolean>();

/**
 * Asks the API which cloud onboarding steps are met, on start, on window
 * focus, on organization switch and when the plan changes. The API sends the
 * activation funnel events from this, once each, unless telemetry is off.
 * Opens cloud onboarding for someone who needs it once per app start, and
 * when their organization gains cloud during the session.
 */
export function CloudOnboardingRequirementsSync() {
	const organizationId = useActiveOrganizationId();
	const navigate = useNavigate();
	const onboardingOpen = useCloudOnboardingOpenStore((s) => s.open);
	const { data, dataUpdatedAt, refetch } =
		cloudTrpc.onboarding.requirements.useQuery(
			{ via: onboardingOpen ? "onboarding" : "product" },
			{
				enabled: !!organizationId,
				staleTime: RECHECK_AFTER_MS,
				refetchOnWindowFocus: true,
				retry: false,
			},
		);
	const { data: plan } = cloudTrpc.billing.activePlan.useQuery(undefined, {
		enabled: false,
	});
	const planKey = plan
		? `${plan.organizationId}:${plan.planTier}:${plan.autumnPlanId}`
		: null;

	// The `via` switch shows another cache entry, which can be older than the last answer.
	const handledUpTo = useRef(0);
	useEffect(() => {
		if (!organizationId) return;
		handledUpTo.current = Date.now();
		void refetch();
	}, [organizationId, refetch]);

	const lastPlanKey = useRef(planKey);
	useEffect(() => {
		if (planKey === lastPlanKey.current) return;
		lastPlanKey.current = planKey;
		if (organizationId) void refetch();
	}, [planKey, organizationId, refetch]);

	useEffect(() => {
		if (!organizationId || dataUpdatedAt <= handledUpTo.current) return;
		handledUpTo.current = dataUpdatedAt;
		if (typeof data?.eligible !== "boolean") return;
		const trigger = onboardingOpenTrigger({
			requirements: data,
			firstAnswer: !launchChecked,
			wasEligible: eligibleByOrganization.get(organizationId) ?? null,
			dismissed: isCloudOnboardingDismissed(),
		});
		launchChecked = true;
		eligibleByOrganization.set(organizationId, data.eligible);
		if (!trigger) return;
		const key =
			trigger === "launch"
				? "cloud-onboarding-launch"
				: `cloud-onboarding-upgrade:${organizationId}`;
		void electronTrpcClient.appRun.claimOnce
			.mutate({ key })
			.then((claimed) => {
				if (!claimed) return;
				void navigate({
					to: "/new-workspace",
					search: { host: CLOUD_HOST_ID, onboarding: trigger },
				});
			})
			.catch(() => {});
	}, [data, dataUpdatedAt, organizationId, navigate]);

	return null;
}
