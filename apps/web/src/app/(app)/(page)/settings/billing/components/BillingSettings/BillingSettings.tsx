"use client";

import { Trans } from "@lingui/react/macro";
import {
	isPaymentFailingStatus,
	planForInterval,
	subscriptionIsYearly,
} from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import type { LimitAction } from "@superset/ui/cloud-usage-page";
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
		organization,
		isOwner,
		membersQuery,
		activePlan,
		plan,
		catalogQuery,
		currentFamily,
		isSwitching,
		planLabel,
		planHint,
		seatHint,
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

	const handleLimitAction = async () => {
		if (limitAction?.kind === "buy") {
			setIsBuyOpen(true);
			return;
		}
		const seats = membersQuery.data?.length;
		const target =
			upgradeFamily &&
			planForInterval(
				upgradeFamily,
				(activePlan && subscriptionIsYearly(activePlan)) ?? true,
			);
		if (!upgradeFamily || !target || !seats) return;
		await upgrade({
			planId: target.id,
			planName: upgradeFamily.name,
			annual: target.interval === "year",
			seats,
		});
	};

	if (isLoading) {
		return (
			<p className="py-16 text-center text-sm text-muted-foreground">
				<Trans>Loading...</Trans>
			</p>
		);
	}

	return (
		<div className="mx-auto max-w-4xl space-y-8">
			<div>
				<h2 className="text-xl font-medium">
					<Trans>Billing</Trans>
				</h2>
				{organization && (
					<p className="mt-1 text-sm text-muted-foreground">
						{organization.name}
					</p>
				)}
			</div>

			{isPaymentFailing && (
				<div className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
					<p className="text-sm">
						<Trans>
							Your last payment failed. Update your payment method to keep Pro.
						</Trans>
					</p>
					{isOwner && (
						<Button
							size="sm"
							variant="outline"
							className="shrink-0"
							disabled={isOpeningPortal}
							onClick={() => openPortal("payment_method_update")}
						>
							<Trans>Update payment method</Trans>
						</Button>
					)}
				</div>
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

			<div className="flex items-center justify-between gap-8 border-t pt-6">
				<div className="min-w-0">
					<div className="text-sm font-medium">
						<Trans>{planLabel} plan</Trans>
					</div>
					{planHint && (
						<div className="mt-1 text-sm text-muted-foreground">{planHint}</div>
					)}
					{seatHint && (
						<div className="mt-1 text-sm text-muted-foreground">{seatHint}</div>
					)}
				</div>
				<div className="shrink-0">
					{isSetToCancel
						? isOwner && (
								<RestorePlanButton
									planLabel={isSwitching ? planLabel : null}
									isRestoring={isRestoring}
									onRestore={handleRestore}
								/>
							)
						: plan !== "enterprise" && (
								<Button variant="outline" size="sm" asChild>
									<Link href="/settings/billing/plans">
										<Trans>Change plan</Trans>
									</Link>
								</Button>
							)}
				</div>
			</div>

			<CloudUsageCard
				organizationId={activeOrganizationId ?? null}
				canBuy={isOwner}
				isBuyOpen={isBuyOpen}
				onBuyOpenChange={setIsBuyOpen}
				onEditPaymentMethod={() => openPortal("payment_method_update")}
				showUsageLink={cloudUsageEnabled}
			/>

			{plan === "pro" && isOwner && (
				<>
					<BillingDetails
						onEdit={openPortal}
						isOpeningPortal={isOpeningPortal}
					/>
					<RecentInvoices />
				</>
			)}

			<PlanChangeDialog
				change={pendingChange}
				isConfirming={isConfirming}
				onConfirm={confirmChange}
				onDismiss={dismissChange}
			/>

			<p className="border-t pt-6 text-sm text-muted-foreground">
				<Trans>
					For questions about billing,{" "}
					<a href={COMPANY.MAIL_TO} className="text-primary hover:underline">
						contact us
					</a>
					.
				</Trans>
			</p>
		</div>
	);
}
