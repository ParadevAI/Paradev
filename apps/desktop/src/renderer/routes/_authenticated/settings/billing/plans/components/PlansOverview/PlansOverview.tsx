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
import { useState } from "react";
import { env } from "renderer/env.renderer";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { usePlanCatalog } from "renderer/hooks/usePlanCatalog";
import { track } from "renderer/lib/analytics";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { CurrentPlanCard } from "../../../components/CurrentPlanCard";
import { PlanChangeDialog } from "../../../components/PlanChangeDialog";
import { useBillingActions } from "../../../hooks/useBillingActions";

export function PlansOverview() {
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

	const openUrl = electronTrpc.external.openUrl.useMutation();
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
		plan !== "enterprise" && (catalog.length > 0 || catalogQuery.isError);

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
								? (familyForPlan(catalog, activePlan.scheduledPlanId)?.family
										.name ?? null)
								: null
						}
						switchAt={activePlan?.scheduledAt}
						periodEnd={activePlan?.periodEnd}
						status={activePlan?.status}
					/>
				</div>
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
