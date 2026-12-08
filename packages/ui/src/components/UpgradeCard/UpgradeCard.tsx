import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import {
	PLAN_PRICE_CURRENCY,
	type PlanFamily,
	type PlanInterval,
} from "@superset/shared/billing";
import {
	COMPARISON_SECTIONS,
	type ComparisonValue,
	comparisonValue,
	familyComparisonValues,
} from "@superset/shared/plan-comparison";
import type { ReactNode } from "react";
import { HiCheck } from "react-icons/hi2";
import { BOX } from "../CloudUsagePage/constants";
import { Section } from "../Section";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";

interface UpgradeCardProps {
	/** The plan the button buys. */
	family: PlanFamily;
	seatPrice: { amount: number; interval: PlanInterval };
	/** Null on the free plan. */
	currentFamily: PlanFamily | null;
	isUpgrading: boolean;
	onUpgrade: () => void;
	/** The app's link to the plans page. */
	plansLink: ReactNode;
}

export function UpgradeCard({
	family,
	seatPrice,
	currentFamily,
	isUpgrading,
	onUpgrade,
	plansLink,
}: UpgradeCardProps) {
	const { i18n } = useLingui();
	const { formatCurrency } = useFormat();
	const planName = family.name;
	const price = formatCurrency(seatPrice.amount, PLAN_PRICE_CURRENCY, {
		minimumFractionDigits: 0,
	});
	const yearlyTotal = price;

	const text = (value: ComparisonValue | null) =>
		typeof value === "object" && value !== null ? i18n._(value) : value;
	const targetValues = familyComparisonValues(family, i18n);
	const currentValues = currentFamily
		? familyComparisonValues(currentFamily, i18n)
		: undefined;
	const additions = COMPARISON_SECTIONS.flatMap((section) => section.rows)
		.map((row) => ({
			row,
			value: text(comparisonValue(row, "paid", targetValues)),
			current: text(
				comparisonValue(row, currentFamily ? "paid" : "free", currentValues),
			),
		}))
		.filter(
			({ value, current }) =>
				value !== null && value !== false && value !== current,
		);

	return (
		<Section title={<Trans>Upgrade to {planName}</Trans>} action={plansLink}>
			<Card className={BOX}>
				<CardContent className="space-y-4">
					<div className="flex items-center justify-between gap-8">
						<div className="text-sm font-medium">
							{seatPrice.interval === "year" ? (
								<Trans>{yearlyTotal} per user, billed yearly</Trans>
							) : (
								<Trans>{price} per user/month</Trans>
							)}
						</div>
						<Button
							size="sm"
							className="shrink-0"
							disabled={isUpgrading}
							onClick={onUpgrade}
						>
							<Trans>Upgrade</Trans>
						</Button>
					</div>
					{additions.length > 0 && (
						<ul className="grid gap-x-8 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2">
							{additions.map(({ row, value }) => (
								<li key={row.id} className="flex items-start gap-2">
									<HiCheck
										className="mt-0.5 size-4 shrink-0 text-foreground"
										aria-hidden
									/>
									<span>
										{i18n._(row.label)}
										{typeof value === "string" && (
											<span className="text-foreground"> {value}</span>
										)}
									</span>
								</li>
							))}
						</ul>
					)}
				</CardContent>
			</Card>
		</Section>
	);
}
