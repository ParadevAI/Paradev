"use client";

import { Trans } from "@lingui/react/macro";
import { type PlanFamily, planForInterval } from "@superset/shared/billing";
import { COMPANY } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import {
	type PlanCardAction,
	PlanComparison,
} from "@superset/ui/plan-comparison";
import posthog from "posthog-js";
import { useState } from "react";
import { PlanRow } from "../../../components/PlanRow";
import { useBillingPlan } from "../../../hooks/useBillingPlan";
import { PlanChangeDialog } from "./components/PlanChangeDialog";
import { PlanList } from "./components/PlanList";

interface PlansSettingsProps {
	/** The organization the caller wants billed; see `useBillingPlan`. */
	organizationId?: string;
	selectedPlan?: string;
	yearly?: boolean;
}

export function PlansSettings({
	organizationId,
	selectedPlan,
	yearly,
}: PlansSettingsProps) {
	const [manualYearly, setIsYearly] = useState(yearly);
	const {
		isLoading,
		organization,
		membersQuery,
		members,
		isOwner,
		memberCount,
		activePlan,
		plan,
		cancelAt,
		catalogQuery,
		catalog,
		currentFamily,
		subscribedYearly,
		isSwitching,
		offersPlans,
		planLabel,
		planHint,
		seatHint,
		actions: {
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
		},
	} = useBillingPlan(organizationId);
	const isYearly = manualYearly ?? subscribedYearly ?? true;
	const subscriptionInterval =
		subscribedYearly === null ? null : subscribedYearly ? "year" : "month";

	const handleUpgrade = async (family: PlanFamily) => {
		const target = planForInterval(family, isYearly);
		if (memberCount === undefined || !target) return;
		await upgrade({
			planId: target.id,
			planName: family.name,
			annual: target.interval === "year",
			seats: memberCount,
		});
	};

	const handlePlanAction = async (
		action: PlanCardAction,
		family: PlanFamily | undefined,
	) => {
		if (action === "contact") {
			posthog.capture("enterprise_trial_requested", {
				source: "billing_plans",
			});
			window.location.assign(COMPANY.MAIL_TO);
			return;
		}
		if (action === "upgrade" && family) await handleUpgrade(family);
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
					<Trans>Plans</Trans>
				</h2>
				{organization && (
					<p className="mt-1 text-sm text-muted-foreground">
						{organization.name}
					</p>
				)}
			</div>

			{offersPlans && (
				<div className="@container">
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
					<div className="hidden @min-[820px]:block">
						<PlanComparison
							catalog={catalog}
							loadFailed={catalogQuery.isError}
							onRetry={() => catalogQuery.refetch()}
							currentPlan={plan}
							currentColumn={
								plan === "pro" ? (currentFamily?.family ?? "pro") : plan
							}
							planResolved={activePlan !== undefined}
							cancelAt={cancelAt}
							subscribedYearly={subscribedYearly}
							isYearly={isYearly}
							onYearlyChange={setIsYearly}
							canChangePlan={members === undefined ? null : isOwner}
							isUpgrading={isUpgrading}
							highlightedFamily={selectedPlan}
							onAction={handlePlanAction}
						/>
					</div>
					<div className="@min-[820px]:hidden">
						<PlanList
							catalog={catalog}
							onFreePlan={plan === "free"}
							currentFamily={currentFamily?.family ?? null}
							subscriptionInterval={subscriptionInterval}
							isYearly={isYearly}
							onYearlyChange={setIsYearly}
							highlightedFamily={selectedPlan}
							canChangePlan={members === undefined ? null : isOwner}
							isBusy={isUpgrading || memberCount === undefined}
							loadFailed={catalogQuery.isError}
							onRetry={() => catalogQuery.refetch()}
							onSelect={handleUpgrade}
						/>
					</div>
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
					plan === "pro" &&
					isOwner && (
						<Button
							variant="ghost"
							size="sm"
							onClick={handleCancel}
							disabled={isCanceling}
							className="text-muted-foreground hover:text-destructive"
						>
							{isCanceling ? (
								<Trans>Canceling...</Trans>
							) : (
								<Trans>Cancel plan</Trans>
							)}
						</Button>
					)
				}
			/>

			<PlanChangeDialog
				change={pendingChange}
				isConfirming={isConfirming}
				onConfirm={confirmChange}
				onDismiss={dismissChange}
			/>
		</div>
	);
}
