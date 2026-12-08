import { Trans, useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import type { PlanTier } from "@superset/shared/billing";
import type { ReactNode } from "react";

interface CurrentPlanProps {
	plan: PlanTier;
	planName?: string | null;
	periodEnd?: Date | null;
	cancelAt?: Date | null;
	nextPlanName?: string | null;
	switchAt?: Date | null;
	children?: ReactNode;
}

export function CurrentPlan({
	plan,
	planName,
	periodEnd,
	cancelAt,
	nextPlanName,
	switchAt,
	children,
}: CurrentPlanProps) {
	const { t } = useLingui();
	const planLabel =
		planName ??
		{
			free: t({ message: "Free" }),
			pro: t({ message: "Pro" }),
			enterprise: t({ message: "Enterprise" }),
		}[plan];
	const hint =
		nextPlanName && switchAt
			? t({
					message: `Switches to ${nextPlanName} on ${formatDate(switchAt)}.`,
				})
			: cancelAt
				? t({ message: `Cancels ${formatDate(cancelAt)}.` })
				: plan === "pro" && periodEnd
					? t({ message: `Renews ${formatDate(periodEnd)}.` })
					: null;

	return (
		<section className="space-y-2">
			<h3 className="text-sm font-medium">
				<Trans context="billing">Plan</Trans>
			</h3>
			<div className="flex items-center justify-between gap-8">
				<div className="min-w-0">
					<div className="text-sm font-medium">
						<Trans>{planLabel} plan</Trans>
					</div>
					{hint && (
						<div className="mt-1 text-sm text-muted-foreground">{hint}</div>
					)}
				</div>
				<div className="shrink-0">{children}</div>
			</div>
		</section>
	);
}
