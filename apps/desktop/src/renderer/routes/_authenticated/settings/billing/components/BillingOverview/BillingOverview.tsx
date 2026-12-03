import { Trans } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import {
	familyForPlan,
	isPaymentFailingStatus,
	type PlanFamily,
	planForInterval,
	subscriptionIsYearly,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import {
	type PlanCardAction,
	PlanComparison,
} from "@superset/ui/plan-comparison";
import { useState } from "react";
import { env } from "renderer/env.renderer";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { track } from "renderer/lib/analytics";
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
	const {
		upgrade,
		cancel: handleCancel,
		restore: handleRestore,
		isUpgrading,
		isCanceling,
		isRestoring,
		pendingChange,
		confirmChange,
		dismissChange,
		isConfirming,
	} = useBillingActions();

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

	const { plan, isReady: planResolved, activePlan } = useCurrentPlan();
	const activeOrgId = useActiveOrganizationId();

	// Seats are billed from this — never derive it from an unresolved query.
	// undefined (not 0) keeps the upgrade action disabled until it loads. It is
	// the same list rendered above, which excludes members pending deletion, so
	// checkout bills exactly the seats the organization can see.
	const memberCount =
		members && members.length > 0 ? members.length : undefined;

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
	const showPlansItem = isItemVisible(
		SETTING_ITEM_ID.BILLING_PLANS,
		visibleItems,
	);

	const catalogQuery = usePlanCatalog();
	const catalog = catalogQuery.data ?? [];
	const cancelAt = activePlan?.cancelAt;
	const currentFamily =
		plan === "pro"
			? (familyForPlan(catalog, activePlan?.autumnPlanId)?.family ?? null)
			: null;
	const subscribedYearly = activePlan ? subscriptionIsYearly(activePlan) : null;
	const [yearlyChoice, setYearlyChoice] = useState<{
		organizationId: string | null;
		yearly: boolean;
	} | null>(null);
	const manualYearly =
		yearlyChoice?.organizationId === activeOrgId ? yearlyChoice.yearly : null;
	const isYearly = manualYearly ?? subscribedYearly ?? true;
	const showPlans =
		showPlansItem &&
		plan !== "enterprise" &&
		(catalog.length > 0 || catalogQuery.isError);

	const handlePlanAction = async (
		action: PlanCardAction,
		family: PlanFamily | undefined,
	) => {
		if (action === "contact") {
			track("enterprise_trial_requested", { source: "billing_plans" });
			openUrl.mutate(COMPANY.MAIL_TO);
			return;
		}
		if (action !== "upgrade" || !family || memberCount === undefined) return;
		const target = planForInterval(family, isYearly);
		if (!target) return;
		await upgrade({
			planId: target.id,
			planName: family.name,
			annual: target.interval === "year",
			seats: memberCount,
			source: "billing_plans",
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
				{showOverview && (
					<div>
						<h3 className="text-sm font-medium mb-2">
							<Trans context="billing">Plan</Trans>
						</h3>
						<div className="divide-y divide-border">
							<CurrentPlanCard
								currentPlan={plan}
								planName={currentFamily?.name}
								onCancel={handleCancel}
								isCanceling={isCanceling}
								onRestore={handleRestore}
								isRestoring={isRestoring}
								cancelAt={cancelAt}
								nextPlanName={
									activePlan?.scheduledPlanId
										? (familyForPlan(catalog, activePlan.scheduledPlanId)
												?.family.name ?? null)
										: null
								}
								switchAt={activePlan?.scheduledAt}
								periodEnd={activePlan?.periodEnd}
								status={activePlan?.status}
							/>
						</div>
					</div>
				)}
				{showPlans && (
					<div>
						<h3 className="text-sm font-medium mb-2">
							<Trans>Plans</Trans>
						</h3>
						{membersQuery.isError && (
							<div className="mb-4 flex items-center gap-3 text-sm text-muted-foreground">
								<Trans>Could not load members.</Trans>
								<Button
									size="sm"
									variant="outline"
									onClick={() => membersQuery.refetch()}
								>
									<Trans>Retry</Trans>
								</Button>
							</div>
						)}
						<PlanComparison
							catalog={catalog}
							loadFailed={catalogQuery.isError}
							onRetry={() => catalogQuery.refetch()}
							currentPlan={plan}
							currentColumn={
								plan === "pro" ? (currentFamily?.family ?? "pro") : plan
							}
							planResolved={planResolved}
							cancelAt={cancelAt}
							subscribedYearly={subscribedYearly}
							isYearly={isYearly}
							onYearlyChange={(yearly) =>
								setYearlyChoice({ organizationId: activeOrgId, yearly })
							}
							canChangePlan={members === undefined ? null : isOwner}
							isUpgrading={isUpgrading}
							onAction={handlePlanAction}
						/>
					</div>
				)}
				{showOverview && (
					<CloudUsageCard organizationId={activeOrgId} canBuy={isOwner} />
				)}
				{showOverview && isOwner && plan !== "free" && <BillingDetails />}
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
