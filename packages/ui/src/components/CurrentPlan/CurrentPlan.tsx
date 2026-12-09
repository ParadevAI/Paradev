import { msg } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import { useFormat } from "@superset/i18n/react";
import {
	type CatalogPlan,
	PLAN_PRICE_CURRENCY,
	type PlanTier,
} from "@superset/shared/billing";
import { Fragment, type ReactNode } from "react";
import { Section } from "../Section";

const YEARLY_PRICE = msg({ message: "{yearlyTotal} per user, billed yearly" });

interface CurrentPlanProps {
	plan: PlanTier;
	planName?: string | null;
	periodEnd?: Date | null;
	cancelAt?: Date | null;
	nextPlanName?: string | null;
	switchAt?: Date | null;
	/** The catalog plan the organization is billed on. */
	catalogPlan?: CatalogPlan | null;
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
	catalogPlan,
	seats,
	members,
	children,
}: CurrentPlanProps) {
	const { t, i18n } = useLingui();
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
		plan === "pro" && catalogPlan
			? formatCurrency(catalogPlan.seatPrice, PLAN_PRICE_CURRENCY, {
					minimumFractionDigits: 0,
				})
			: null;

	const parts: { key: string; text: ReactNode }[] =
		plan === "free"
			? [
					{ key: "free", text: <Trans>Free</Trans> },
					{
						key: "members",
						text: members != null && (
							<Plural value={members} one="# member" other="# members" />
						),
					},
				]
			: [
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
						text: seats != null && (
							<Plural value={seats} one="# seat" other="# seats" />
						),
					},
					{ key: "hint", text: hint },
				];
	const details = parts.filter((part) => part.text);

	return (
		<Section title={<Trans context="billing">Plan</Trans>}>
			<div className="flex items-center justify-between gap-8">
				<div className="min-w-0">
					<div className="text-sm font-medium">
						<Trans>{planLabel} plan</Trans>
					</div>
					{details.length > 0 && (
						<div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
							{details.map((part, index) => (
								<Fragment key={part.key}>
									{index > 0 && <span aria-hidden>·</span>}
									<span>{part.text}</span>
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
