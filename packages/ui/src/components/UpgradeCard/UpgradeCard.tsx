import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import {
	type CatalogPlan,
	PLAN_PRICE_CURRENCY,
	type PlanFamily,
} from "@superset/shared/billing";
import { comparisonAdditions } from "@superset/shared/plan-comparison";
import type { ReactNode } from "react";
import { HiCheck } from "react-icons/hi2";
import { Section } from "../Section";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";

const YEARLY_PRICE = msg({ message: "{yearlyTotal} per user, billed yearly" });

interface UpgradeCardProps {
	/** From `upgradeOffer`: the family the button buys, at the plan it bills. */
	offer: { family: PlanFamily; plan: CatalogPlan };
	/** Null on the free plan. */
	currentFamily: PlanFamily | null;
	isUpgrading: boolean;
	onUpgrade: () => void;
	/** The app's link to the plans page. */
	plansLink: ReactNode;
}

export function UpgradeCard({
	offer,
	currentFamily,
	isUpgrading,
	onUpgrade,
	plansLink,
}: UpgradeCardProps) {
	const { i18n } = useLingui();
	const { formatCurrency } = useFormat();
	const planName = offer.family.name;
	const price = formatCurrency(offer.plan.seatPrice, PLAN_PRICE_CURRENCY, {
		minimumFractionDigits: 0,
	});
	const additions = comparisonAdditions(offer.family, currentFamily, i18n);

	return (
		<Section title={<Trans>Upgrade to {planName}</Trans>} action={plansLink}>
			<Card className="border-0 bg-muted shadow-none">
				<CardContent className="space-y-4">
					<div className="flex items-center justify-between gap-8">
						<div className="text-sm font-medium">
							{offer.plan.interval === "year" ? (
								i18n._({ ...YEARLY_PRICE, values: { yearlyTotal: price } })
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
