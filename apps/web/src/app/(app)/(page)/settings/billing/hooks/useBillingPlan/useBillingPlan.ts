"use client";

import { useLingui } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import { formatDate } from "@superset/i18n/format";
import {
	familyForPlan,
	isPaymentFailingStatus,
	resolveCurrentPlan,
	subscriptionIsYearly,
} from "@superset/shared/billing";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTRPC } from "@/trpc/react";
import { useBillingActions } from "../useBillingActions";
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
	const { data: activePlan } = useQuery(trpc.billing.activePlan.queryOptions());
	const subscribedYearly = activePlan ? subscriptionIsYearly(activePlan) : null;

	const organization = organizations?.find(
		(candidate) => candidate.id === activeOrganizationId,
	);
	const currentMember = members?.find(
		(member) => member.userId === session?.user?.id,
	);
	const isOwner = currentMember?.role === "owner";
	// Seats are billed from this, so an unresolved list keeps checkout off.
	const memberCount =
		members && members.length > 0 ? members.length : undefined;

	const plan = resolveCurrentPlan({
		subscriptionPlan: activePlan?.plan,
		sessionPlan: session?.session?.plan,
		subscriptionsLoaded: activePlan !== undefined,
	});
	const cancelAt = activePlan?.cancelAt;
	const usesAutumn = activePlan?.billingProvider === "autumn";
	const catalogQuery = usePlanCatalog({
		organizationId: activeOrganizationId,
		enabled: usesAutumn,
	});
	const catalog = catalogQuery.data ?? [];
	const scheduledAt = activePlan?.scheduledAt;
	const nextPlanName = activePlan?.scheduledPlanId
		? (familyForPlan(catalog, activePlan.scheduledPlanId)?.family.name ?? null)
		: null;
	const isSwitching = Boolean(nextPlanName && scheduledAt);
	const currentFamily =
		plan === "pro"
			? (familyForPlan(catalog, activePlan?.autumnPlanId)?.family ?? null)
			: null;
	const periodEnd = activePlan?.periodEnd;
	const isPaymentFailing = isPaymentFailingStatus(activePlan?.status);
	const offersPlans =
		(plan === "free" || (plan === "pro" && usesAutumn && !cancelAt)) &&
		(catalog.length > 0 || catalogQuery.isError);

	const invalidatePlan = () =>
		queryClient.invalidateQueries({
			queryKey: trpc.billing.activePlan.queryKey(),
		});

	const actions = useBillingActions({
		activeOrganizationId,
		activePlan,
		plan,
		invalidatePlan,
	});

	const planLabel = currentFamily
		? currentFamily.name
		: {
				free: t({ message: "Free" }),
				pro: t({ message: "Pro" }),
				enterprise: t({ message: "Enterprise" }),
			}[plan];

	const planHint =
		plan === "enterprise"
			? t({ message: "Managed by your organization admin." })
			: isSwitching && scheduledAt
				? t({
						message: `Switches to ${nextPlanName} on ${formatDate(scheduledAt)}.`,
					})
				: cancelAt
					? t({
							message: `Cancels ${formatDate(cancelAt)} — downgrades to Free at the end of the billing period.`,
						})
					: plan === "pro" && periodEnd
						? t({ message: `Renews ${formatDate(periodEnd)}.` })
						: null;
	const seatHint =
		plan === "pro" && !cancelAt && !isPaymentFailing && periodEnd
			? t({
					message: `Seats removed mid-cycle stay active until ${formatDate(periodEnd)}.`,
				})
			: null;

	return {
		isLoading:
			sessionPending || switchingOrganization || activePlan === undefined,
		activeOrganizationId,
		organization,
		membersQuery,
		members,
		isOwner,
		memberCount,
		activePlan,
		plan,
		cancelAt,
		usesAutumn,
		catalogQuery,
		catalog,
		currentFamily,
		subscribedYearly,
		isSwitching,
		isPaymentFailing,
		offersPlans,
		planLabel,
		planHint,
		seatHint,
		actions,
	};
}
