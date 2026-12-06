import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@superset/i18n";
import { isPaymentFailingStatus } from "@superset/shared/billing";
import { Button } from "@superset/ui/button";
import { format } from "date-fns";
import { PLANS, type PlanTier } from "../../constants";

interface CurrentPlanCardProps {
	currentPlan: PlanTier;
	planName?: string | null;
	onCancel?: () => void;
	/** Replaces Cancel plan with Change plan, on every plan but Enterprise. */
	onChangePlan?: () => void;
	isCanceling?: boolean;
	onRestore?: () => void;
	isRestoring?: boolean;
	cancelAt?: Date | null;
	nextPlanName?: string | null;
	switchAt?: Date | null;
	periodEnd?: Date | null;
	status?: string | null;
}

export function CurrentPlanCard({
	currentPlan,
	planName: catalogPlanName,
	onCancel,
	onChangePlan,
	isCanceling,
	onRestore,
	isRestoring,
	cancelAt,
	nextPlanName,
	switchAt,
	periodEnd,
	status,
}: CurrentPlanCardProps) {
	const { t } = useLingui();
	const plan = PLANS[currentPlan];
	const planName =
		currentPlan === "pro" && catalogPlanName
			? catalogPlanName
			: i18n._(plan.name);
	const isPaidPlan = currentPlan !== "free";
	const isEnterprise = currentPlan === "enterprise";
	const isCancelingAtPeriodEnd = isPaidPlan && !isEnterprise && !!cancelAt;
	const isSwitching =
		isPaidPlan && !isEnterprise && !!nextPlanName && !!switchAt;
	const isPaymentFailing = isPaidPlan && isPaymentFailingStatus(status);

	// While collection is failing the period end is not a renewal we can
	// promise, so this row drops that line — the banner above covers it. A
	// scheduled cancellation still shows: the banner never mentions it, and it
	// is the date the organization actually loses access.
	const hint =
		isSwitching && switchAt
			? t({
					message: `Switches to ${nextPlanName} on ${format(new Date(switchAt), "MMMM d, yyyy")}.`,
				})
			: isPaymentFailing && !isCancelingAtPeriodEnd
				? null
				: isCancelingAtPeriodEnd && cancelAt
					? t({
							message: `Cancels ${format(new Date(cancelAt), "MMMM d, yyyy")}, then downgrades to Free at the end of the billing period.`,
						})
					: isEnterprise
						? t({
								message: "Managed by your organization admin.",
							})
						: isPaidPlan && periodEnd
							? t({
									message: `Renews ${format(new Date(periodEnd), "MMMM d, yyyy")}.`,
								})
							: `${i18n._(plan.description)}.`;
	const seatHint =
		isPaidPlan &&
		!isEnterprise &&
		!isCancelingAtPeriodEnd &&
		!isPaymentFailing &&
		periodEnd
			? t({
					message: `Seats removed mid-cycle stay active until ${format(new Date(periodEnd), "MMMM d, yyyy")}.`,
				})
			: null;

	return (
		<div className="flex items-center justify-between gap-8 py-3">
			<div className="min-w-0 flex-1">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium">
						<Trans>{planName} plan</Trans>
					</span>
					{isPaidPlan && (
						<span className="inline-flex items-center rounded-md bg-foreground px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-background">
							{planName}
						</span>
					)}
				</div>
				{hint && (
					<div className="text-xs mt-0.5 text-muted-foreground">{hint}</div>
				)}
				{seatHint && (
					<div className="text-xs mt-0.5 text-muted-foreground">{seatHint}</div>
				)}
			</div>
			{isCancelingAtPeriodEnd || isSwitching ? (
				<div className="shrink-0">
					<Button
						variant="ghost"
						size="sm"
						onClick={onRestore}
						disabled={isRestoring}
						className="text-primary"
					>
						{isRestoring ? (
							<Trans>Restoring...</Trans>
						) : isSwitching ? (
							<Trans>Keep {planName}</Trans>
						) : (
							<Trans>Restore plan</Trans>
						)}
					</Button>
				</div>
			) : onChangePlan ? (
				!isEnterprise && (
					<div className="shrink-0">
						<Button variant="outline" size="sm" onClick={onChangePlan}>
							<Trans>Change plan</Trans>
						</Button>
					</div>
				)
			) : (
				isPaidPlan &&
				!isEnterprise && (
					<div className="shrink-0">
						<Button
							variant="ghost"
							size="sm"
							onClick={onCancel}
							disabled={isCanceling}
							className="text-muted-foreground hover:text-destructive"
						>
							{isCanceling ? (
								<Trans>Canceling...</Trans>
							) : (
								<Trans>Cancel plan</Trans>
							)}
						</Button>
					</div>
				)
			)}
		</div>
	);
}
