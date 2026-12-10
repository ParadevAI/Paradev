import { Trans } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	familyForPlan,
	isPaymentFailingStatus,
	upgradeOffer,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import type { BillingPortalFlow } from "@superset/ui/billing-details";
import { BillingHeader } from "@superset/ui/billing-header";
import { Button } from "@superset/ui/button";
import type { LimitAction } from "@superset/ui/cloud-usage-page";
import { CurrentPlan } from "@superset/ui/current-plan";
import { LimitReachedBanner } from "@superset/ui/limit-reached-banner";
import { PageLink } from "@superset/ui/page-link";
import { PaymentFailedBanner } from "@superset/ui/payment-failed-banner";
import { toast } from "@superset/ui/sonner";
import { UpgradeCard } from "@superset/ui/upgrade-card";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { env } from "renderer/env.renderer";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	isItemVisible,
	SETTING_ITEM_ID,
	type SettingItemId,
} from "../../../utils/settings-search";
import { useBillingActions } from "../../hooks/useBillingActions";
import { PlanChangeDialog } from "../PlanChangeDialog";
import { RestorePlanButton } from "../RestorePlanButton";
import { BillingDetails } from "./components/BillingDetails";
import { CloudUsageCard } from "./components/CloudUsageCard";
import { RecentInvoices } from "./components/RecentInvoices";

interface BillingOverviewProps {
	visibleItems?: SettingItemId[] | null;
}

export function BillingOverview({ visibleItems }: BillingOverviewProps) {
	const { data: session } = authClient.useSession();
	const navigate = useNavigate();
	const {
		upgrade,
		restore: handleRestore,
		isUpgrading,
		isRestoring,
		pendingChange,
		confirmChange,
		dismissChange,
		isConfirming,
	} = useBillingActions();
	const { data: usage } = cloudTrpc.billing.cloudUsage.useQuery(undefined);
	const [isBuyOpen, setIsBuyOpen] = useState(false);

	// Ownership must be judged against the org being billed. The session's
	// active organization is shared by every window, so reading membership from
	// it would grant or withhold owner-only billing actions based on whatever
	// org another window happens to be showing. This member list is scoped
	// server-side by the organization header this window sends.
	const membersQuery = cloudTrpc.organization.listMembers.useQuery({
		includeDeactivated: false,
	});
	const members = membersQuery.data;
	const currentUserId = session?.user?.id;
	const currentMember = members?.find((m) => m.userId === currentUserId);
	const isOwner = currentMember?.role === "owner";

	const { plan, activePlan, isReady, loadFailed, retry } = useCurrentPlan();
	const activeOrgId = useActiveOrganizationId();

	const isPaymentFailing = isPaymentFailingStatus(activePlan?.status);
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const contact = () => openUrl.mutate(COMPANY.MAIL_TO);
	const { data: nextCharge } = cloudTrpc.billing.upcomingCharge.useQuery(
		undefined,
		{ enabled: plan === "pro" },
	);
	const { data: details } = cloudTrpc.billing.details.useQuery(undefined, {
		enabled: isOwner,
	});
	const portal = cloudTrpc.billing.portal.useMutation();
	const editPaymentMethod = (flowType: BillingPortalFlow) =>
		portal
			.mutateAsync({ flowType })
			.then((result) => result?.url && openUrl.mutate(result.url))
			.catch((error) => toast.error(errorMessage(error)));

	const showOverview = isItemVisible(
		SETTING_ITEM_ID.BILLING_OVERVIEW,
		visibleItems,
	);
	const showPlan =
		showOverview || isItemVisible(SETTING_ITEM_ID.BILLING_PLANS, visibleItems);

	const catalogQuery = usePlanCatalog();
	const catalog = catalogQuery.data ?? [];
	const cancelAt = activePlan?.cancelAt;
	const current =
		plan === "pro" ? familyForPlan(catalog, activePlan?.autumnPlanId) : null;
	const currentFamily = current?.family ?? null;
	const nextPlanName = activePlan?.scheduledPlanId
		? (familyForPlan(catalog, activePlan.scheduledPlanId)?.family.name ?? null)
		: null;
	const isSwitching = !!nextPlanName && !!activePlan?.scheduledAt;
	const offer =
		plan === "enterprise" || (plan === "pro" && (cancelAt || isSwitching))
			? null
			: upgradeOffer(catalog, currentFamily, activePlan);
	const limitAction: LimitAction = usage?.pack
		? { kind: "buy" }
		: offer
			? { kind: "upgrade", planName: offer.family.name }
			: null;
	const showUpgradeCard = isOwner && !!offer;
	const canSeeInvoices =
		currentMember?.role === "owner" || currentMember?.role === "admin";

	const startUpgrade = async () => {
		if (!offer || !members?.length) return;
		await upgrade({
			planId: offer.plan.id,
			planName: offer.family.name,
			annual: offer.plan.interval === "year",
			seats: members.length,
			source: "billing_overview",
			returnUrl: env.NEXT_PUBLIC_WEB_URL,
		});
	};

	const handleLimitAction = async () => {
		if (limitAction?.kind === "buy") {
			setIsBuyOpen(true);
			return;
		}
		await startUpgrade();
	};

	if (loadFailed) {
		return (
			<div className="p-6 max-w-4xl w-full flex items-center gap-3 text-sm text-muted-foreground">
				<Trans>Could not load billing.</Trans>
				<Button size="sm" variant="outline" onClick={retry}>
					<Trans>Retry</Trans>
				</Button>
			</div>
		);
	}

	if (!isReady) {
		return null;
	}

	return (
		<div className="p-6 max-w-4xl w-full space-y-10">
			<BillingHeader
				contactLink={
					<button type="button" onClick={contact}>
						<Trans>Contact us</Trans>
					</button>
				}
				plansLink={
					<PageLink>
						<Link to="/settings/billing/plans">
							<Trans>All plans</Trans>
						</Link>
					</PageLink>
				}
			/>
			{isPaymentFailing && (
				<PaymentFailedBanner
					isOwner={isOwner}
					isOpeningPortal={portal.isPending}
					onUpdatePaymentMethod={() =>
						editPaymentMethod("payment_method_update")
					}
				/>
			)}
			{showOverview && usage?.limitReached && (
				<LimitReachedBanner
					resetsAt={usage.resetsAt}
					isOwner={isOwner}
					action={limitAction}
					isBusy={
						limitAction?.kind === "upgrade" &&
						(isUpgrading || membersQuery.isPending)
					}
					onAction={handleLimitAction}
				/>
			)}
			{showPlan && (
				<>
					<CurrentPlan
						plan={plan}
						planName={currentFamily?.name}
						periodEnd={activePlan?.periodEnd}
						cancelAt={cancelAt}
						nextPlanName={nextPlanName}
						switchAt={activePlan?.scheduledAt}
						catalogPlan={current?.plan}
						nextCharge={nextCharge}
						seats={usage?.seats ?? null}
						members={members?.length ?? null}
					>
						{plan === "pro" && (cancelAt || isSwitching) ? (
							isOwner && (
								<RestorePlanButton
									planName={isSwitching ? (currentFamily?.name ?? null) : null}
									isRestoring={isRestoring}
									onRestore={handleRestore}
								/>
							)
						) : plan === "enterprise" ? (
							<Button variant="outline" size="sm" onClick={contact}>
								<Trans>Contact us</Trans>
							</Button>
						) : (
							!(plan === "free" && showUpgradeCard) && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => navigate({ to: "/settings/billing/plans" })}
								>
									{plan === "free" ? (
										<Trans>Upgrade</Trans>
									) : (
										<Trans>Change plan</Trans>
									)}
								</Button>
							)
						)}
					</CurrentPlan>
					{showUpgradeCard && offer && (
						<UpgradeCard
							offer={offer}
							currentFamily={currentFamily}
							isUpgrading={isUpgrading || membersQuery.isPending}
							onUpgrade={startUpgrade}
						/>
					)}
				</>
			)}
			{showOverview && (
				<CloudUsageCard
					organizationId={activeOrgId}
					canBuy={isOwner}
					isBuyOpen={isBuyOpen}
					onBuyOpenChange={setIsBuyOpen}
					paymentMethod={details?.paymentMethod}
					onEditPaymentMethod={() => editPaymentMethod("payment_method_update")}
				/>
			)}
			{showOverview && isOwner && plan !== "free" && (
				<BillingDetails
					onEdit={editPaymentMethod}
					isOpeningPortal={portal.isPending}
				/>
			)}
			<RecentInvoices showEmpty={canSeeInvoices} />
			<PlanChangeDialog
				change={pendingChange}
				isConfirming={isConfirming}
				onConfirm={confirmChange}
				onDismiss={dismissChange}
			/>
		</div>
	);
}
