import { Trans } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { useFormat } from "@superset/i18n/react";
import {
	familyForPlan,
	isPaymentFailingStatus,
	planForInterval,
	subscriptionIsYearly,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import type { BillingPortalFlow } from "@superset/ui/billing-details";
import { Button } from "@superset/ui/button";
import type { LimitAction } from "@superset/ui/cloud-usage-page";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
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
import { CurrentPlanCard } from "./components/CurrentPlanCard";
import { LimitReachedBanner } from "./components/LimitReachedBanner";
import { PaymentFailedBanner } from "./components/PaymentFailedBanner";
import { RecentInvoices } from "./components/RecentInvoices";

interface BillingOverviewProps {
	visibleItems?: SettingItemId[] | null;
}

export function BillingOverview({ visibleItems }: BillingOverviewProps) {
	const { formatPrice } = useFormat();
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
	const { data: outstandingInvoice } =
		cloudTrpc.billing.outstandingInvoice.useQuery(undefined, {
			enabled: isPaymentFailing,
		});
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
	const amountDue = outstandingInvoice
		? formatPrice(outstandingInvoice.amountDue, outstandingInvoice.currency)
		: null;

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

	const handleLimitAction = async () => {
		if (limitAction?.kind === "buy") {
			setIsBuyOpen(true);
			return;
		}
		const target =
			upgradeFamily &&
			planForInterval(
				upgradeFamily,
				(activePlan && subscriptionIsYearly(activePlan)) ?? true,
			);
		if (!upgradeFamily || !target || !members?.length) return;
		await upgrade({
			planId: target.id,
			planName: upgradeFamily.name,
			annual: target.interval === "year",
			seats: members.length,
			source: "billing_overview",
			returnUrl: env.NEXT_PUBLIC_WEB_URL,
		});
	};

	return (
		<div className="p-6 max-w-4xl w-full">
			<div className="mb-8">
				<h2 className="text-xl font-semibold">
					<Trans>Billing</Trans>
				</h2>
				<p className="text-sm text-muted-foreground mt-1">
					<Trans>
						For questions about billing,{" "}
						<a href={COMPANY.MAIL_TO} className="text-primary hover:underline">
							contact us
						</a>
						.
					</Trans>
				</p>
			</div>

			<div className="space-y-6">
				{isPaymentFailing && (
					<PaymentFailedBanner
						amountDue={amountDue}
						hostedInvoiceUrl={outstandingInvoice?.hostedInvoiceUrl ?? null}
						isOwner={isOwner}
						onPayInvoice={(url) => openUrl.mutate(url)}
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
					<div>
						<h3 className="text-sm font-medium mb-2">
							<Trans context="billing">Plan</Trans>
						</h3>
						<div className="divide-y divide-border">
							<CurrentPlanCard
								currentPlan={plan}
								planName={currentFamily?.name}
								cancelAt={cancelAt}
								nextPlanName={nextPlanName}
								switchAt={activePlan?.scheduledAt}
								periodEnd={activePlan?.periodEnd}
								status={activePlan?.status}
							>
								{plan === "pro" && (cancelAt || isSwitching)
									? isOwner && (
											<RestorePlanButton
												planName={
													isSwitching ? (currentFamily?.name ?? null) : null
												}
												isRestoring={isRestoring}
												onRestore={handleRestore}
											/>
										)
									: plan !== "enterprise" && (
											<Button
												variant="outline"
												size="sm"
												onClick={() =>
													navigate({ to: "/settings/billing/plans" })
												}
											>
												<Trans>Change plan</Trans>
											</Button>
										)}
							</CurrentPlanCard>
						</div>
					</div>
				)}
				{showOverview && (
					<CloudUsageCard
						organizationId={activeOrgId}
						canBuy={isOwner}
						isBuyOpen={isBuyOpen}
						onBuyOpenChange={setIsBuyOpen}
						paymentMethod={details?.paymentMethod}
						onEditPaymentMethod={() =>
							editPaymentMethod("payment_method_update")
						}
					/>
				)}
				{showOverview && isOwner && plan !== "free" && details && (
					<BillingDetails
						details={details}
						onEdit={editPaymentMethod}
						isOpeningPortal={portal.isPending}
					/>
				)}
				<RecentInvoices />
			</div>
			<PlanChangeDialog
				change={pendingChange}
				isConfirming={isConfirming}
				onConfirm={confirmChange}
				onDismiss={dismissChange}
			/>
		</div>
	);
}
