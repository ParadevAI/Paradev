"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import Link from "next/link";
import { useBillingPlan } from "../../hooks/useBillingPlan";
import { PlanRow } from "../PlanRow";
import { CloudUsageCard } from "./components/CloudUsageCard";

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
		plan,
		cancelAt,
		isSwitching,
		isPaymentFailing,
		offersPlans,
		planLabel,
		planHint,
		seatHint,
		actions: {
			restore: handleRestore,
			openPortal,
			isRestoring,
			isOpeningPortal,
		},
	} = useBillingPlan(organizationId);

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

			<PlanRow
				planLabel={planLabel}
				planHint={planHint}
				seatHint={seatHint}
				isOwner={isOwner}
				restore={{
					visible: plan === "pro" && Boolean(cancelAt || isSwitching),
					isSwitching,
					isRestoring,
					onRestore: handleRestore,
				}}
				action={
					offersPlans && (
						<Button variant="outline" size="sm" asChild>
							<Link href="/settings/billing/plans">
								<Trans>Change plan</Trans>
							</Link>
						</Button>
					)
				}
			/>

			<CloudUsageCard
				organizationId={activeOrganizationId ?? null}
				canBuy={isOwner}
				showUsageLink={cloudUsageEnabled}
			/>

			{plan === "pro" && isOwner && (
				<div className="flex items-center justify-between gap-8 border-t pt-6">
					<div>
						<div className="text-sm font-medium">
							<Trans>Invoices and payment method</Trans>
						</div>
					</div>
					<Button
						variant="outline"
						size="sm"
						className="shrink-0"
						disabled={isOpeningPortal}
						onClick={() => openPortal("general")}
					>
						<Trans>Manage billing</Trans>
					</Button>
				</div>
			)}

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
