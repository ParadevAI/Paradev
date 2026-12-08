"use client";

import { Trans } from "@lingui/react/macro";
import {
	isPaymentFailingStatus,
	planForInterval,
	subscriptionIsYearly,
} from "@superset/shared/billing";
import { Button } from "@superset/ui/button";
import type { LimitAction } from "@superset/ui/cloud-usage-page";
import { CurrentPlan } from "@superset/ui/current-plan";
import { PageLink } from "@superset/ui/page-link";
import { PaymentFailedBanner } from "@superset/ui/payment-failed-banner";
import { UpgradeCard } from "@superset/ui/upgrade-card";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { useTRPC } from "@/trpc/react";
import { useBillingActions } from "../../hooks/useBillingActions";
import { useBillingPlan } from "../../hooks/useBillingPlan";
import { PlanChangeDialog } from "../PlanChangeDialog";
import { RestorePlanButton } from "../RestorePlanButton";
import { BillingDetails } from "./components/BillingDetails";
import { CloudUsageCard } from "./components/CloudUsageCard";
import { LimitReachedBanner } from "./components/LimitReachedBanner";
import { RecentInvoices } from "./components/RecentInvoices";

interface BillingSettingsProps {
	/**
	 * The organization the caller wants billed, when it may differ from this
	 * session's active one: the mobile app links here with its own active
	 * organization, and the two sessions do not share that choice.
	 */
	organizationId?: string;
	cloudUsageEnabled: boolean;
}

export function BillingSettings({
	organizationId,
	cloudUsageEnabled,
}: BillingSettingsProps) {
	const {
		isLoading,
		activeOrganizationId,
		isOwner,
		role,
		membersQuery,
		activePlan,
		plan,
		catalogQuery,
		currentFamily,
		isSwitching,
		nextPlanName,
	} = useBillingPlan(organizationId);
	const {
		upgrade,
		restore: handleRestore,
		openPortal,
		isUpgrading,
		isRestoring,
		isOpeningPortal,
		pendingChange,
		confirmChange,
		dismissChange,
		isConfirming,
	} = useBillingActions({ activeOrganizationId, activePlan, plan });
	const trpc = useTRPC();
	const { data: usage } = useQuery(trpc.billing.cloudUsage.queryOptions());
	const [isBuyOpen, setIsBuyOpen] = useState(false);
	const isPaymentFailing = isPaymentFailingStatus(activePlan?.status);
	const isSetToCancel =
		plan === "pro" && Boolean(activePlan?.cancelAt || isSwitching);
	const upgradeFamily =
		plan === "enterprise" || isSetToCancel
			? undefined
			: catalogQuery.data?.find(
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
	const showUpgradeCard = isOwner && !!upgradeTarget;
	const currentPlanPrice = currentFamily
		? [
				currentFamily.monthly,
				currentFamily.yearly,
				...currentFamily.legacy,
			].find((candidate) => candidate?.id === activePlan?.autumnPlanId)
		: null;

	const startUpgrade = async () => {
		const seats = membersQuery.data?.length;
		if (!upgradeFamily || !upgradeTarget || !seats) return;
		await upgrade({
			planId: upgradeTarget.id,
			planName: upgradeFamily.name,
			annual: upgradeTarget.interval === "year",
			seats,
		});
	};

	const handleLimitAction = async () => {
		if (limitAction?.kind === "buy") {
			setIsBuyOpen(true);
			return;
		}
		await startUpgrade();
	};

	if (isLoading) {
		return (
			<p className="py-16 text-center text-sm text-muted-foreground">
				<Trans>Loading...</Trans>
			</p>
		);
	}

	return (
		<div className="mx-auto max-w-4xl space-y-10">
			<h2 className="text-xl font-semibold">
				<Trans>Billing</Trans>
			</h2>

			{isPaymentFailing && (
				<PaymentFailedBanner
					isOwner={isOwner}
					isOpeningPortal={isOpeningPortal}
					onUpdatePaymentMethod={() => openPortal("payment_method_update")}
				/>
			)}

			{usage?.limitReached && (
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

			<CurrentPlan
				plan={plan}
				planName={currentFamily?.name}
				periodEnd={activePlan?.periodEnd}
				cancelAt={activePlan?.cancelAt}
				nextPlanName={nextPlanName}
				switchAt={activePlan?.scheduledAt}
				seatPrice={
					currentPlanPrice && {
						amount: currentPlanPrice.seatPrice,
						interval: currentPlanPrice.interval,
					}
				}
				seats={usage?.seats ?? null}
				members={membersQuery.data?.length ?? null}
			>
				{isSetToCancel
					? isOwner && (
							<RestorePlanButton
								planLabel={isSwitching ? (currentFamily?.name ?? null) : null}
								isRestoring={isRestoring}
								onRestore={handleRestore}
							/>
						)
					: plan !== "enterprise" &&
						!(plan === "free" && showUpgradeCard) && (
							<Button variant="outline" size="sm" asChild>
								<Link href="/settings/billing/plans">
									{plan === "free" ? (
										<Trans>Upgrade</Trans>
									) : (
										<Trans>Change plan</Trans>
									)}
								</Link>
							</Button>
						)}
			</CurrentPlan>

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
							<Link href="/settings/billing/plans">
								<Trans>Compare plans</Trans>
							</Link>
						</PageLink>
					}
				/>
			)}

			<CloudUsageCard
				organizationId={activeOrganizationId ?? null}
				canBuy={isOwner}
				isBuyOpen={isBuyOpen}
				onBuyOpenChange={setIsBuyOpen}
				onEditPaymentMethod={() => openPortal("payment_method_update")}
				showUsageLink={cloudUsageEnabled}
			/>

			{isOwner && plan !== "free" && (
				<BillingDetails onEdit={openPortal} isOpeningPortal={isOpeningPortal} />
			)}
			<RecentInvoices showEmpty={role === "owner" || role === "admin"} />

			<PlanChangeDialog
				change={pendingChange}
				isConfirming={isConfirming}
				onConfirm={confirmChange}
				onDismiss={dismissChange}
			/>
		</div>
	);
}
