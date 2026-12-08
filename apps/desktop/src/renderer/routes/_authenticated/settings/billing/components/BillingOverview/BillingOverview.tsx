import { Trans } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	familyForPlan,
	isPaymentFailingStatus,
	planForInterval,
	subscriptionIsYearly,
} from "@superset/shared/billing";
import type { BillingPortalFlow } from "@superset/ui/billing-details";
import { Button } from "@superset/ui/button";
import type { LimitAction } from "@superset/ui/cloud-usage-page";
import { CurrentPlan } from "@superset/ui/current-plan";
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
import { LimitReachedBanner } from "./components/LimitReachedBanner";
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

	const { plan, activePlan } = useCurrentPlan();
	const activeOrgId = useActiveOrganizationId();

	const isPaymentFailing = isPaymentFailingStatus(activePlan?.status);
	const openUrl = electronTrpc.external.openUrl.useMutation();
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
	const currentFamily =
		plan === "pro"
			? (familyForPlan(catalog, activePlan?.autumnPlanId)?.family ?? null)
			: null;
	const nextPlanName = activePlan?.scheduledPlanId
		? (familyForPlan(catalog, activePlan.scheduledPlanId)?.family.name ?? null)
		: null;
	const isSwitching = !!nextPlanName && !!activePlan?.scheduledAt;
	const upgradeFamily =
		plan === "enterprise" || (plan === "pro" && (cancelAt || isSwitching))
			? undefined
			: catalog.find(
					(family) =>
						family.pack &&
						family.displayOrder > (currentFamily?.displayOrder ?? -1),
				);
	const limitAction: LimitAction = usage?.pack
		? { kind: "buy" }
		: upgradeFamily
			? { kind: "upgrade", planName: upgradeFamily.name }
			: null;

	const upgradeTarget =
		upgradeFamily &&
		planForInterval(
			upgradeFamily,
			(activePlan && subscriptionIsYearly(activePlan)) ?? true,
		);
	const showUpgradeCard = showPlan && isOwner && !!upgradeTarget;
	const currentPlanPrice = currentFamily
		? [
				currentFamily.monthly,
				currentFamily.yearly,
				...currentFamily.legacy,
			].find((candidate) => candidate?.id === activePlan?.autumnPlanId)
		: null;
	const canSeeInvoices =
		currentMember?.role === "owner" || currentMember?.role === "admin";

	const startUpgrade = async () => {
		if (!upgradeFamily || !upgradeTarget || !members?.length) return;
		await upgrade({
			planId: upgradeTarget.id,
			planName: upgradeFamily.name,
			annual: upgradeTarget.interval === "year",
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

	return (
		<div className="p-6 max-w-4xl w-full space-y-10">
			<h2 className="text-xl font-semibold">
				<Trans>Billing</Trans>
			</h2>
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
				<CurrentPlan
					plan={plan}
					planName={currentFamily?.name}
					periodEnd={activePlan?.periodEnd}
					cancelAt={cancelAt}
					nextPlanName={nextPlanName}
					switchAt={activePlan?.scheduledAt}
					seatPrice={
						currentPlanPrice && {
							amount: currentPlanPrice.seatPrice,
							interval: currentPlanPrice.interval,
						}
					}
					seats={usage?.seats ?? null}
					members={members?.length ?? null}
				>
					{plan === "pro" && (cancelAt || isSwitching)
						? isOwner && (
								<RestorePlanButton
									planName={isSwitching ? (currentFamily?.name ?? null) : null}
									isRestoring={isRestoring}
									onRestore={handleRestore}
								/>
							)
						: plan !== "enterprise" &&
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
							)}
				</CurrentPlan>
			)}
			{showUpgradeCard && upgradeFamily && upgradeTarget && (
				<UpgradeCard
					family={upgradeFamily}
					seatPrice={{
						amount: upgradeTarget.seatPrice,
						interval: upgradeTarget.interval,
					}}
					currentFamily={currentFamily}
					isUpgrading={isUpgrading || membersQuery.isPending}
					onUpgrade={startUpgrade}
					plansLink={
						<PageLink>
							<Link to="/settings/billing/plans">
								<Trans>Compare plans</Trans>
							</Link>
						</PageLink>
					}
				/>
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
