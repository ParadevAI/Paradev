import { Trans } from "@lingui/react/macro";
import {
	familyForPlan,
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
import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { Redirect } from "renderer/components/Redirect";
import { env } from "renderer/env.renderer";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { track } from "renderer/lib/analytics";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { PlanChangeDialog } from "../../../components/PlanChangeDialog";
import { RestorePlanButton } from "../../../components/RestorePlanButton";
import { useBillingActions } from "../../../hooks/useBillingActions";

export function PlansOverview() {
	const { highlight } = useSearch({
		from: "/_authenticated/settings/billing/plans/",
	});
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

	const membersQuery = cloudTrpc.organization.listMembers.useQuery({
		includeDeactivated: false,
	});
	const members = membersQuery.data;
	const isOwner =
		members?.find((m) => m.userId === session?.user?.id)?.role === "owner";

	const { plan, isReady: planResolved, activePlan } = useCurrentPlan();
	const activeOrgId = useActiveOrganizationId();

	const memberCount = members?.length || undefined;

	const openUrl = electronTrpc.external.openUrl.useMutation();
	const catalogQuery = usePlanCatalog();
	const catalog = catalogQuery.data ?? [];
	const cancelAt = activePlan?.cancelAt;
	const nextPlanName = activePlan?.scheduledPlanId
		? (familyForPlan(catalog, activePlan.scheduledPlanId)?.family.name ?? null)
		: null;
	const isSwitching = !!nextPlanName && !!activePlan?.scheduledAt;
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
		plan !== "enterprise" && (catalog.length > 0 || catalogQuery.isError);

	const currentPlanAction =
		plan === "pro" &&
		isOwner &&
		(cancelAt || isSwitching ? (
			<RestorePlanButton
				planName={isSwitching ? (currentFamily?.name ?? null) : null}
				isRestoring={isRestoring}
				onRestore={handleRestore}
			/>
		) : (
			<Button
				variant="ghost"
				size="sm"
				onClick={handleCancel}
				disabled={isCanceling}
				className="w-full text-muted-foreground hover:text-destructive"
			>
				{isCanceling ? <Trans>Canceling...</Trans> : <Trans>Cancel plan</Trans>}
			</Button>
		));
	const tableHasCurrentPlan =
		showPlans && catalog.length > 0 && (plan !== "pro" || !!currentFamily);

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

	if (planResolved && plan === "enterprise") {
		return <Redirect to="/settings/billing" replace />;
	}

	return (
		<div className="p-6 max-w-4xl w-full">
			<div className="mb-8">
				<h2 className="text-xl font-semibold">
					<Trans>Plans</Trans>
				</h2>
			</div>

			<div className="space-y-6">
				{showPlans && (
					<div>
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
							highlightedFamily={highlight}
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
							currentPlanAction={currentPlanAction}
						/>
					</div>
				)}
				{!tableHasCurrentPlan &&
					!catalogQuery.isLoading &&
					currentPlanAction && (
						<div className="inline-flex">{currentPlanAction}</div>
					)}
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
