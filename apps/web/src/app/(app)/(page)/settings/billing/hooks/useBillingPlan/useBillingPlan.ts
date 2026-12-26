"use client";

import { useLingui } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import { familyForPlan, resolveCurrentPlan } from "@superset/shared/billing";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTRPC } from "@/trpc/react";
import { usePlanCatalog } from "../usePlanCatalog";

/**
 * The plan state the Billing and Plans pages share. `organizationId` is the
 * organization the caller wants billed, when it may differ from this session's
 * active one: the mobile app links here with its own active organization, and
 * the two sessions do not share that choice.
 */
export function useBillingPlan(organizationId: string | undefined) {
	const { t } = useLingui();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { data: session, isPending: sessionPending } = authClient.useSession();

	const activeOrganizationId = session?.session?.activeOrganizationId;
	const switchingOrganization =
		!!session && !!organizationId && organizationId !== activeOrganizationId;
	const notMemberMessage = t({
		message: "You are not a member of that organization.",
	});

	useEffect(() => {
		if (!switchingOrganization) return;
		let cancelled = false;
		authClient.organization
			.setActive({ organizationId })
			.then(() => queryClient.invalidateQueries())
			.catch(() => {
				if (!cancelled) toast.error(notMemberMessage);
			});
		return () => {
			cancelled = true;
		};
	}, [switchingOrganization, organizationId, queryClient, notMemberMessage]);

	const { data: organizations } = useQuery(
		trpc.user.myOrganizations.queryOptions(),
	);
	const membersQuery = useQuery(
		trpc.organization.listMembers.queryOptions({ includeDeactivated: false }),
	);
	const members = membersQuery.data;
	const activePlanQuery = useQuery(trpc.billing.activePlan.queryOptions());
	const activePlan = activePlanQuery.data;

	const organization = organizations?.find(
		(candidate) => candidate.id === activeOrganizationId,
	);
	const currentMember = members?.find(
		(member) => member.userId === session?.user?.id,
	);
	const isOwner = currentMember?.role === "owner";

	const plan = resolveCurrentPlan({
		subscriptionPlan: activePlan?.plan,
		sessionPlan: session?.session?.plan,
		subscriptionsLoaded: activePlan !== undefined,
	});
	const cancelAt = activePlan?.cancelAt;
	const catalogQuery = usePlanCatalog({
		organizationId: activeOrganizationId,
		enabled: activePlan?.billingProvider === "autumn",
	});
	const catalog = catalogQuery.data ?? [];
	const scheduledAt = activePlan?.scheduledAt;
	const nextPlanName = activePlan?.scheduledPlanId
		? (familyForPlan(catalog, activePlan.scheduledPlanId)?.family.name ?? null)
		: null;
	const isSwitching = Boolean(nextPlanName && scheduledAt);
	const current =
		plan === "pro" ? familyForPlan(catalog, activePlan?.autumnPlanId) : null;
	const currentFamily = current?.family ?? null;

	return {
		isLoading:
			sessionPending || switchingOrganization || activePlan === undefined,
		loadFailed: activePlanQuery.isError && activePlan === undefined,
		retry: () => activePlanQuery.refetch(),
		activeOrganizationId,
		organization,
		isOwner,
		role: currentMember?.role ?? null,
		membersQuery,
		activePlan,
		plan,
		catalogQuery,
		currentFamily,
		currentPlan: current?.plan ?? null,
		cancelAt,
		isSwitching,
		nextPlanName,
	};
}
