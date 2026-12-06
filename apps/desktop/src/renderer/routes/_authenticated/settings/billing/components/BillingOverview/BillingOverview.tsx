import { Trans } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import {
	familyForPlan,
	isPaymentFailingStatus,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import { useNavigate } from "@tanstack/react-router";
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
import { RestorePlanButton } from "../RestorePlanButton";
import { BillingDetails } from "./components/BillingDetails";
import { CloudUsageCard } from "./components/CloudUsageCard";
import { CurrentPlanCard } from "./components/CurrentPlanCard";
import { PaymentFailedBanner } from "./components/PaymentFailedBanner";
import { RecentInvoices } from "./components/RecentInvoices";

interface BillingOverviewProps {
	visibleItems?: SettingItemId[] | null;
}

export function BillingOverview({ visibleItems }: BillingOverviewProps) {
	const { formatPrice } = useFormat();
	const { data: session } = authClient.useSession();
	const navigate = useNavigate();
	const { restore: handleRestore, isRestoring } = useBillingActions();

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
												keepPlanName={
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
					<CloudUsageCard organizationId={activeOrgId} canBuy={isOwner} />
				)}
				{showOverview && isOwner && plan !== "free" && <BillingDetails />}
				<RecentInvoices />
			</div>
		</div>
	);
}
