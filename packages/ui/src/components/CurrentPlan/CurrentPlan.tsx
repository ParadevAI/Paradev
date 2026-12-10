import { msg } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import { useFormat } from "@superset/i18n/react";
import {
	type CatalogPlan,
	PLAN_PRICE_CURRENCY,
	type PlanTier,
} from "@superset/shared/billing";
import type { ReactNode } from "react";

const YEARLY_PRICE = msg({ message: "{yearlyTotal} per user, billed yearly" });

function unbrokenDate(date: Date) {
	return formatDate(date).replaceAll(" ", "\u00a0");
}

interface NextCharge {
	amountDue: number;
	currency: string;
	date: Date;
	plusUsage: boolean;
}

interface CurrentPlanProps {
	plan: PlanTier;
	planName?: string | null;
	periodEnd?: Date | null;
	cancelAt?: Date | null;
	nextPlanName?: string | null;
	switchAt?: Date | null;
	catalogPlan?: CatalogPlan | null;
	nextCharge?: NextCharge | null;
	seats?: number | null;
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
	catalogPlan,
	nextCharge,
	seats,
	members,
	children,
}: CurrentPlanProps) {
	const { t, i18n } = useLingui();
	const { formatCurrency, formatPrice } = useFormat();
	const planLabel =
		planName ??
		{
			free: t({ message: "Free" }),
			pro: t({ message: "Pro" }),
			enterprise: t({ message: "Enterprise" }),
		}[plan];
	const charge =
		plan === "pro" && nextCharge
			? formatPrice(nextCharge.amountDue, nextCharge.currency, {
					minimumFractionDigits: nextCharge.amountDue % 100 === 0 ? 0 : 2,
				})
			: null;
	const hint =
		nextPlanName && switchAt
			? t({
					message: `Switches to ${nextPlanName} on ${unbrokenDate(switchAt)}`,
				})
			: cancelAt
				? t({ message: `Cancels on ${unbrokenDate(cancelAt)}` })
				: charge && nextCharge
					? nextCharge.plusUsage
						? t({
								message: `Renews at ${charge} plus usage on ${unbrokenDate(nextCharge.date)}`,
							})
						: t({
								message: `Renews at ${charge} on ${unbrokenDate(nextCharge.date)}`,
							})
					: plan !== "free" && periodEnd
						? t({ message: `Renews on ${unbrokenDate(periodEnd)}` })
						: null;
	const price =
		plan === "pro" && catalogPlan
			? formatCurrency(catalogPlan.seatPrice, PLAN_PRICE_CURRENCY, {
					minimumFractionDigits: 0,
				})
			: null;

	const parts: { key: string; text: ReactNode }[] = [
		{
			key: "price",
			text:
				price &&
				(catalogPlan?.interval === "year" ? (
					i18n._({ ...YEARLY_PRICE, values: { yearlyTotal: price } })
				) : (
					<Trans>{price} per user/month</Trans>
				)),
		},
		{
			key: "seats",
			text:
				plan === "free"
					? members != null && (
							<Plural value={members} one="# member" other="# members" />
						)
					: seats != null && (
							<Plural value={seats} one="# seat" other="# seats" />
						),
		},
		{ key: "hint", text: hint },
	];
	const details = parts.filter((part) => part.text);

	return (
		<section className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
			<div className="min-w-0">
				<h3 className="text-base font-semibold">
					<Trans>{planLabel} plan</Trans>
				</h3>
				{details.length > 0 && (
					// Each part draws its "·" in a gutter the -ml-5 hides, so a part that starts a line shows none.
					<div className="mt-1 overflow-hidden text-sm text-muted-foreground">
						<div className="-ml-5 flex flex-wrap">
							{details.map((part) => (
								<span
									key={part.key}
									className="-indent-5 pl-5 before:inline-block before:w-5 before:indent-0 before:text-center before:content-['·'_/_'']"
								>
									{part.text}
								</span>
							))}
						</div>
					</div>
				)}
			</div>
			{children && <div className="shrink-0">{children}</div>}
		</section>
	);
}
