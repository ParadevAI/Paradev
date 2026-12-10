"use client";

import { Trans } from "@lingui/react/macro";
import {
	isPaymentFailingStatus,
	planForInterval,
	upgradeOffer,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { BillingHeader } from "@superset/ui/billing-header";
import { Button } from "@superset/ui/button";
import type { LimitAction } from "@superset/ui/cloud-usage-page";
import { CurrentPlan } from "@superset/ui/current-plan";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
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
		currentPlan,
		isSwitching,
		nextPlanName,
	} = useBillingPlan(organizationId);
	const {
		upgrade,
		restore: handleRestore,
		cancel: handleCancel,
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
	const { data: nextCharge } = useQuery({
		...trpc.billing.upcomingCharge.queryOptions(),
		enabled: plan === "pro",
	});
	const contact = () => window.location.assign(COMPANY.MAIL_TO);
	const [isBuyOpen, setIsBuyOpen] = useState(false);
	const isPaymentFailing = isPaymentFailingStatus(activePlan?.status);
	const isSetToCancel =
		plan === "pro" && Boolean(activePlan?.cancelAt || isSwitching);
	const offer =
		plan === "enterprise" || isSetToCancel
			? null
			: upgradeOffer(catalogQuery.data ?? [], currentFamily, activePlan);
	const limitAction: LimitAction = usage?.pack
		? { kind: "buy" }
		: offer
			? { kind: "upgrade", planName: offer.family.name }
			: null;
	const showUpgradeCard = isOwner && !!offer;
	const yearlyPlan =
		currentFamily && currentPlan?.interval === "month"
			? planForInterval(currentFamily, true)
			: null;
	const switchToYearly = async () => {
		const seats = membersQuery.data?.length;
		if (yearlyPlan?.interval !== "year" || !currentFamily || !seats) return;
		await upgrade({
			planId: yearlyPlan.id,
			planName: currentFamily.name,
			annual: true,
			seats,
		});
	};

	const startUpgrade = async () => {
		const seats = membersQuery.data?.length;
		if (!offer || !seats) return;
		await upgrade({
			planId: offer.plan.id,
			planName: offer.family.name,
			annual: offer.plan.interval === "year",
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
			<BillingHeader
				onContact={contact}
				plansLink={
					<PageLink>
						<Link href="/settings/billing/plans">
							<Trans>All plans</Trans>
						</Link>
					</PageLink>
				}
			/>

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
				catalogPlan={currentPlan}
				nextCharge={nextCharge}
				seats={usage?.seats ?? null}
				members={membersQuery.data?.length ?? null}
			>
				{isSetToCancel ? (
					isOwner && (
						<RestorePlanButton
							planLabel={isSwitching ? (currentFamily?.name ?? null) : null}
							isRestoring={isRestoring}
							onRestore={handleRestore}
						/>
					)
				) : plan === "enterprise" ? (
					<Button variant="outline" size="sm" onClick={contact}>
						<Trans>Contact us</Trans>
					</Button>
				) : plan === "pro" && isOwner ? (
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button variant="outline" size="sm">
								<Trans>Manage</Trans>
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							{yearlyPlan?.interval === "year" && (
								<DropdownMenuItem onSelect={switchToYearly}>
									<Trans>Switch to yearly billing</Trans>
								</DropdownMenuItem>
							)}
							<DropdownMenuItem asChild>
								<Link href="/settings/billing/plans">
									<Trans>Change plan</Trans>
								</Link>
							</DropdownMenuItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem variant="destructive" onSelect={handleCancel}>
								<Trans>Cancel plan</Trans>
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				) : (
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
					)
				)}
			</CurrentPlan>

			{showUpgradeCard && offer && (
				<UpgradeCard
					offer={offer}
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
