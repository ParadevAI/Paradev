import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import { useFormat } from "@superset/i18n/react";
import {
	PLAN_PRICE_CURRENCY,
	type PlanInterval,
	type PlanTier,
} from "@superset/shared/billing";
import { Fragment, type ReactNode } from "react";
import { Section } from "../Section";

interface CurrentPlanProps {
	plan: PlanTier;
	planName?: string | null;
	periodEnd?: Date | null;
	cancelAt?: Date | null;
	nextPlanName?: string | null;
	switchAt?: Date | null;
	/** The catalog price of the plan the organization is on. */
	seatPrice?: { amount: number; interval: PlanInterval } | null;
	/** Billed seats, from `billing.cloudUsage`; null when not known. */
	seats?: number | null;
	/** Shown on the free plan only. */
	members?: number | null;
	children?: ReactNode;
}

export function CurrentPlan({
	plan,
	planName,
	periodEnd,
	cancelAt,
	nextPlanName,
	switchAt,
	seatPrice,
	seats,
	members,
	children,
}: CurrentPlanProps) {
	const { t } = useLingui();
	const { formatCurrency } = useFormat();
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
				: plan !== "free" && periodEnd
					? t({ message: `Renews ${formatDate(periodEnd)}.` })
					: null;
	const price =
		plan === "pro" && seatPrice
			? formatCurrency(seatPrice.amount, PLAN_PRICE_CURRENCY, {
					minimumFractionDigits: 0,
				})
			: null;
	const yearlyTotal = price;

	const details: { key: string; text: ReactNode }[] =
		plan === "free"
			? [
					{ key: "free", text: <Trans>Free</Trans> },
					...(members != null
						? [
								{
									key: "members",
									text: (
										<Plural value={members} one="# member" other="# members" />
									),
								},
							]
						: []),
				]
			: [
					...(price
						? [
								{
									key: "price",
									text:
										seatPrice?.interval === "year" ? (
											<Trans>{yearlyTotal} per user, billed yearly</Trans>
										) : (
											<Trans>{price} per user/month</Trans>
										),
								},
							]
						: []),
					...(seats != null
						? [
								{
									key: "seats",
									text: <Plural value={seats} one="# seat" other="# seats" />,
								},
							]
						: []),
					...(hint ? [{ key: "hint", text: hint }] : []),
				];

	return (
		<Section title={<Trans context="billing">Plan</Trans>}>
			<div className="flex items-center justify-between gap-8">
				<div className="min-w-0">
					<div className="text-sm font-medium">
						<Trans>{planLabel} plan</Trans>
					</div>
					{details.length > 0 && (
						<div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
							{details.map((detail, index) => (
								<Fragment key={detail.key}>
									{index > 0 && <span aria-hidden>·</span>}
									<span>{detail.text}</span>
								</Fragment>
							))}
						</div>
					)}
				</div>
				{children && <div className="shrink-0">{children}</div>}
			</div>
		</Section>
	);
}
