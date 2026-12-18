import { useEffect, useRef } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpcClient } from "renderer/lib/trpc-client";
import { useCloudOnboardingStore } from "renderer/routes/_authenticated/stores/cloudOnboardingStore";
import { cloudOnboardingChoice } from "renderer/routes/_authenticated/utils/cloudOnboardingChoices";
import {
	createRequirementsSyncState,
	handleRequirementsAnswer,
} from "./utils/handleRequirementsAnswer";

const RECHECK_AFTER_MS = 5 * 60_000;

const syncState = createRequirementsSyncState();

/**
 * Asks the API which cloud onboarding steps are met, on start, on window
 * focus, on organization switch and when the plan changes. The API sends the
 * activation funnel events from this, once each, unless telemetry is off.
 * Opens cloud onboarding for someone who needs it once per app start, and
 * when their organization gains cloud during the session.
 */
export function CloudOnboardingRequirementsSync() {
	const organizationId = useActiveOrganizationId();
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id ?? null;
	const onboardingOpen = useCloudOnboardingStore((s) => s.open);
	const requestOpen = useCloudOnboardingStore((s) => s.requestOpen);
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
	useEffect(() => {
		if (!organizationId) return;
		syncState.handledUpTo = Date.now();
		void refetch();
	}, [organizationId, refetch]);

	const lastPlanKey = useRef(planKey);
	useEffect(() => {
		if (planKey === lastPlanKey.current) return;
		lastPlanKey.current = planKey;
		if (organizationId) void refetch();
	}, [planKey, organizationId, refetch]);

	useEffect(() => {
		if (!organizationId || !userId) return;
		const choice = cloudOnboardingChoice(userId);
		const open = handleRequirementsAnswer(syncState, {
			userId,
			organizationId,
			requirements: data,
			answeredAt: dataUpdatedAt,
			dismissed: choice.dismissed === true,
			reachedFirstTask: choice.reachedFirstTask === true,
		});
		if (!open) return;
		void electronTrpcClient.appRun.claimOnce
			.mutate({ key: open.claimKey })
			.then((claimed) => {
				if (!claimed) return;
				requestOpen({ userId, organizationId, trigger: open.trigger });
			})
			.catch(() => {
				// The next answer tries again; a claim the main process already took returns false.
				if (open.trigger === "launch") syncState.launchChecked = false;
			});
	}, [data, dataUpdatedAt, organizationId, userId, requestOpen]);

	return null;
}
